// Command api serves the transformator REST API (and the built SPA).
//
//	api          serve (default)
//	api migrate  apply database migrations and exit
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/forzenson/transformator/internal/ai"
	"github.com/forzenson/transformator/internal/config"
	"github.com/forzenson/transformator/internal/db"
	"github.com/forzenson/transformator/internal/goaltranslate"
	"github.com/forzenson/transformator/internal/httpapi"
	"github.com/forzenson/transformator/internal/store"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	if err := run(); err != nil {
		slog.Error("exit", "err", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg, err := config.Load()
	if err != nil {
		return err
	}
	pool, err := store.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	if len(os.Args) > 1 && os.Args[1] == "migrate" {
		return store.Migrate(ctx, pool)
	}
	if cfg.MigrateOnStart {
		if err := store.Migrate(ctx, pool); err != nil {
			return err
		}
	}
	provider, err := ai.New(cfg.AIProvider, cfg.AIModel)
	if err != nil {
		return err
	}
	// A one-off: TRANSLATE_GOALS=dry logs goals put into English, =apply
	// also writes them (#23). It runs beside the server; remove the variable
	// afterwards.
	if mode := os.Getenv("TRANSLATE_GOALS"); mode == "dry" || mode == "apply" {
		if c, ok := provider.(*ai.Claude); ok {
			go func() {
				tctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Minute)
				defer cancel()
				if _, err := goaltranslate.Run(tctx, db.New(pool), c, mode == "apply"); err != nil {
					slog.Error("translate goals", "err", err)
				}
			}()
		} else {
			slog.Warn("TRANSLATE_GOALS needs AI_PROVIDER=claude")
		}
	}

	go httpapi.PurgeDeletedConversations(ctx, db.New(pool))
	go httpapi.RunCheckIns(ctx, pool)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           httpapi.New(cfg, pool, provider).Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	errc := make(chan error, 1)
	go func() {
		slog.Info("listening", "addr", srv.Addr)
		errc <- srv.ListenAndServe()
	}()
	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdown); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
