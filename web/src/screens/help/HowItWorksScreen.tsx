import { PageHeader } from '../../components/PageHeader'

const steps = [
  'Tell the Coach what you want to achieve. It checks that the goal is realistic and proposes it with points and first steps.',
  'Say yes and the goal lands in My Goals. Nothing is created until you agree.',
  'When you finish, mark it done with a short proof: text and, if you like, a photo.',
  'Done goals earn their points in the Rating, where everyone can cheer 👍 or doubt 💩.',
  'Fill in your Profile (and connect Garmin) so the Coach knows where you start from.',
]

/** A short video of the app, and the same in five lines. */
export function HowItWorksScreen() {
  return (
    <>
      <PageHeader title="How it works" back="/profile" />
      <div className="flex flex-col gap-5 p-4">
        <video
          src="/how-it-works.mp4"
          controls
          playsInline
          preload="metadata"
          aria-label="How TRANSFORMATOR works"
          className="mx-auto aspect-[390/844] w-full max-w-xs rounded-2xl bg-slate-900 shadow"
        />
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-slate-700">
          {steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </div>
    </>
  )
}
