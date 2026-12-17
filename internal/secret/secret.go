// Package secret encrypts small values at rest (a participant's Garmin key)
// with AES-256-GCM under a key from the environment.
package secret

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
)

// Box seals and opens values with one key.
type Box struct{ aead cipher.AEAD }

// New takes the key as 64 hex characters (32 bytes).
func New(hexKey string) (*Box, error) {
	key, err := hex.DecodeString(hexKey)
	if err != nil || len(key) != 32 {
		return nil, errors.New("secret: the key must be 64 hex characters")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &Box{aead: aead}, nil
}

// Seal returns nonce followed by ciphertext. owner (e.g. the user id) is
// bound to it: the value opens only for the same owner, so ciphertexts
// cannot be swapped between users.
func (b *Box) Seal(plain, owner []byte) []byte {
	nonce := make([]byte, b.aead.NonceSize())
	_, _ = rand.Read(nonce)
	return b.aead.Seal(nonce, nonce, plain, owner)
}

// Open reverses Seal for the same owner.
func (b *Box) Open(sealed, owner []byte) ([]byte, error) {
	n := b.aead.NonceSize()
	if len(sealed) < n {
		return nil, fmt.Errorf("secret: sealed value too short")
	}
	return b.aead.Open(nil, sealed[:n], sealed[n:], owner)
}
