import { useState } from "react";
import { Check, Minus } from "lucide-react";
import brandIconUrl from "@brand/greenroom-icon.svg";
import reviewShot from "@/assets/landing-review.png";
import speakShot from "@/assets/landing-speak.png";
import { StageDoor } from "@/components/scene/StageDoor";
import { cn } from "@/lib/format";

const REPO = "https://github.com/AkshatTm/GreenRoom";
const DOWNLOAD = `${REPO}/releases/latest`;

const editions: Array<{ feature: string; web: boolean; windows: boolean }> = [
  { feature: "Camera and microphone recording", web: true, windows: true },
  { feature: "150 topics, timers and research notes", web: true, windows: true },
  { feature: "Three-pass review with 42 checklist items", web: true, windows: true },
  { feature: "Progress, streaks and report export", web: true, windows: true },
  { feature: "Word-for-word transcript with every um and uh", web: false, windows: true },
  { feature: "Pace, pauses and filler measurements", web: false, windows: true },
];

function Cta({ href, primary, children }: { href: string; primary?: boolean; children: string }) {
  return (
    <a
      href={href}
      className={cn(
        "inline-flex h-12 items-center rounded-control px-6 text-[16px] font-medium no-underline transition-colors duration-[var(--dur-fast)]",
        primary
          ? "bg-cue text-cue-ink hover:bg-cue-strong"
          : "border border-border-strong bg-bg/60 text-text hover:bg-surface-2",
      )}
    >
      {children}
    </a>
  );
}

function Included({ value }: { value: boolean }) {
  const Icon = value ? Check : Minus;
  return (
    <td className="w-[88px] py-4 text-center md:w-[140px]">
      <Icon
        aria-hidden="true"
        size={18}
        strokeWidth={1.8}
        className={cn("mx-auto", value ? "text-done" : "text-text-faint")}
      />
      <span className="sr-only">{value ? "Included" : "Not included"}</span>
    </td>
  );
}

export function LandingScreen() {
  const [open, setOpen] = useState(0.3);

  return (
    <div
      className="relative h-full overflow-x-hidden overflow-y-auto bg-bg"
      onScroll={(event) => {
        const { scrollTop, clientHeight } = event.currentTarget;
        setOpen(Math.min(1, 0.3 + (scrollTop / clientHeight) * 1.4));
      }}
    >
      <header className="absolute inset-x-0 top-0 z-10 mx-auto flex max-w-[1200px] items-center justify-between px-5 py-5 md:px-10">
        <span className="flex items-center gap-2.5 text-[17px] font-semibold tracking-[-0.02em] text-text">
          <img src={brandIconUrl} alt="" width={26} height={26} />
          Green Room
        </span>
        <a
          href={REPO}
          className="flex h-10 items-center text-[14px] text-text-muted no-underline transition-colors duration-[var(--dur-fast)] hover:text-text"
        >
          Source on GitHub
        </a>
      </header>

      <main>
        <section className="relative min-h-[100svh]">
          <StageDoor
            aside
            open={open}
            className="absolute inset-x-0 top-0 h-[52svh] [mask-image:linear-gradient(to_bottom,black_75%,transparent)] md:h-full"
          />
          <div className="relative mx-auto flex min-h-[100svh] max-w-[1200px] flex-col justify-end px-5 pt-[52svh] pb-12 md:justify-center md:px-10 md:py-24">
            <h1 className="m-0 max-w-[10ch] text-[52px] leading-[0.98] font-semibold tracking-[-0.04em] text-text md:text-[88px]">
              Speak before it counts.
            </h1>
            <p className="mt-6 mb-0 max-w-[40ch] text-[18px] leading-[1.5] text-text-muted">
              Draw a topic, record a short speech, then mark yourself against a strict checklist.
              Nothing you record is uploaded.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Cta href="/app" primary>
                Practice in your browser
              </Cta>
              <Cta href={DOWNLOAD}>Download for Windows</Cta>
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-[1200px] items-center gap-8 px-5 py-20 md:grid-cols-[1fr_1.6fr] md:gap-16 md:px-10 md:py-32">
          <div>
            <h2 className="m-0 text-[32px] leading-[1.1] font-semibold tracking-[-0.03em] text-text md:text-[40px]">
              A topic, a clock and a red light.
            </h2>
            <p className="mt-5 mb-0 max-w-[44ch] text-[16px] leading-[1.6] text-text-muted">
              Take one of 150 topics or write your own. Set your research and speaking time, make
              your notes, and the door opens on a three second count-in.
            </p>
          </div>
          <img
            src={speakShot}
            alt="The recording screen, with a large countdown over the camera picture"
            width={1280}
            height={800}
            loading="lazy"
            className="h-auto w-full rounded-panel border border-border"
          />
        </section>

        <section className="mx-auto max-w-[1200px] px-5 py-20 md:px-10 md:py-32">
          <h2 className="m-0 max-w-[18ch] text-[32px] leading-[1.1] font-semibold tracking-[-0.03em] text-text md:text-[56px]">
            Listen first. Then watch. Then both.
          </h2>
          <p className="mt-5 mb-10 max-w-[60ch] text-[16px] leading-[1.6] text-text-muted">
            The first pass has no picture and the second has no sound, so a good smile cannot hide a
            weak argument. You rate each item as missing, partly there or strong, and leave with one
            focus for the next take.
          </p>
          <img
            src={reviewShot}
            alt="The review screen, with the recording beside the checklist"
            width={1280}
            height={800}
            loading="lazy"
            className="h-auto w-full rounded-panel border border-border"
          />
        </section>

        <section className="mx-auto max-w-[920px] px-5 py-20 md:px-10 md:py-32">
          <h2 className="m-0 text-[32px] leading-[1.1] font-semibold tracking-[-0.03em] text-text md:text-[40px]">
            Browser or Windows
          </h2>
          <p className="mt-5 mb-8 max-w-[60ch] text-[16px] leading-[1.6] text-text-muted">
            Both keep recordings on your own device. The Windows app adds speech recognition that
            runs on your computer.
          </p>
          <table className="w-full border-collapse text-left text-[14px] text-text md:text-[16px]">
            <thead>
              <tr className="border-b border-border-strong text-[14px] text-text-muted">
                <th scope="col" className="py-3 font-medium">
                  Feature
                </th>
                <th scope="col" className="py-3 text-center font-medium">
                  Browser
                </th>
                <th scope="col" className="py-3 text-center font-medium">
                  Windows
                </th>
              </tr>
            </thead>
            <tbody>
              {editions.map((row) => (
                <tr key={row.feature} className="border-b border-border">
                  <th scope="row" className="py-4 pr-4 font-normal">
                    {row.feature}
                  </th>
                  <Included value={row.web} />
                  <Included value={row.windows} />
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-6 mb-0 max-w-[60ch] text-[14px] leading-[1.6] text-text-muted">
            Browser recordings live in this browser&apos;s storage. Clearing site data deletes them,
            so export any take you want to keep.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Cta href="/app" primary>
              Practice in your browser
            </Cta>
            <Cta href={DOWNLOAD}>Download for Windows</Cta>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-3 border-t border-border px-5 py-8 text-[13px] text-text-muted md:px-10">
        <span>© 2026 Akshat Tomar. Green Room is free and open source under the GNU AGPL v3.0.</span>
        <nav aria-label="Footer" className="flex gap-4">
          <a href="/privacy.html" className="text-text-muted hover:text-text">
            Privacy
          </a>
          <a href="/terms.html" className="text-text-muted hover:text-text">
            Terms
          </a>
          <a href={REPO} className="text-text-muted hover:text-text">
            View the code
          </a>
        </nav>
      </footer>
    </div>
  );
}
