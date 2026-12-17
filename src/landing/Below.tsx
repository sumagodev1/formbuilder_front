import type { PlatformInfo } from '../platform';
import { AnalyticsPreview } from './sections/Analytics';
import { CandidateExperience } from './sections/Candidate';
import { ProcessComparison } from './sections/Comparison';
import { FAQSection } from './sections/Faq';
import { AnimatedFeatureGrid } from './sections/Features';
import { FinalCTA } from './sections/FinalCta';
import { LandingFooter } from './sections/Footer';
import { UseCaseGallery } from './sections/Gallery';
import { ConditionalLogicDemo } from './sections/LogicDemo';
import { InteractiveFormPlayground } from './sections/Playground';
import { MultiProjectShowcase } from './sections/Projects';
import { SecurityShowcase } from './sections/Security';
import { Thread } from './sections/Thread';
import { WorkflowTimeline } from './sections/Workflow';

/* Everything below the hero, loaded as its own chunk right after the first screen. */
export default function Below({ info, pick }: { info: PlatformInfo; pick: { id: string; n: number } | null }) {
  return (
    <>
      <Thread motif="input" />
      <InteractiveFormPlayground />
      <Thread motif="tick" />
      <AnimatedFeatureGrid />
      <Thread motif="progress" />
      <WorkflowTimeline />
      <Thread motif="branch" />
      <ConditionalLogicDemo />
      <MultiProjectShowcase />
      <Thread motif="upload" />
      <CandidateExperience />
      <Thread motif="graph" />
      <AnalyticsPreview />
      <SecurityShowcase />
      <UseCaseGallery pick={pick} />
      <ProcessComparison />
      <Thread motif="check" />
      <FAQSection />
      <FinalCTA />
      <LandingFooter info={info} />
    </>
  );
}
