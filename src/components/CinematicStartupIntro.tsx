import { lazy, Suspense } from "react";

const ReferencePipelineIntro = lazy(() =>
  import("./ReferencePipelineIntro.tsx").then(({ ReferencePipelineIntro }) => ({
    default: ReferencePipelineIntro,
  })),
);

type StartupIntroProps = {
  onComplete: () => void;
};

// The existing app renders this overlay before its unchanged dashboard UI.
export function StartupIntro({ onComplete }: StartupIntroProps) {
  return (
    <Suspense fallback={<div className="nexus-intro-loading" aria-label="Preparing NEXUS intro"><span>NEXUS</span></div>}>
      <ReferencePipelineIntro onComplete={onComplete} />
    </Suspense>
  );
}
