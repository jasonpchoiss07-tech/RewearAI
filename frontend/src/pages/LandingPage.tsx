import { Link } from "react-router-dom";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardList,
  Cpu,
  HeartHandshake,
  Leaf,
  Recycle,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import CategoryBadge from "../components/CategoryBadge";

const howItWorksSteps = [
  {
    step: "01",
    title: "Share Pickup Contact Info",
    description:
      "Provide your name, email, WhatsApp number, and address so your submission summary is ready for future collection coordination.",
    Icon: ClipboardList,
  },
  {
    step: "02",
    title: "Upload a Clothing Photo",
    description:
      "Upload one clear photo of your used clothing item (JPG, PNG, or WEBP up to 5 MB) showing its overall physical condition.",
    Icon: Camera,
  },
  {
    step: "03",
    title: "Receive AI Assessment",
    description:
      "ReWear AI evaluates visible wear and recommends the most suitable path: DONATE, REPAIR, or RECYCLE—or flags unclear photos for manual review.",
    Icon: Cpu,
  },
];

const categories = [
  {
    condition: "GOOD",
    category: "DONATE" as const,
    summary: "Wearable clothing in good overall condition.",
    detail:
      "No major visible tears, structural damage, or severe wear. Ready to be shared with someone who can keep wearing it.",
    Icon: HeartHandshake,
    accentBg: "bg-donate/10 text-donate",
  },
  {
    condition: "MINOR_DAMAGE",
    category: "REPAIR" as const,
    summary: "Clothing with small, repairable defects.",
    detail:
      "Small holes, loose stitching, missing buttons, or minor tears that can be mended to extend the garment's useful life.",
    Icon: Wrench,
    accentBg: "bg-repair/10 text-repair",
  },
  {
    condition: "SEVERE_DAMAGE",
    category: "RECYCLE" as const,
    summary: "Clothing with extensive visible damage.",
    detail:
      "Large rips, heavily worn fabric, or damage unsuitable for normal wear or practical repair—best directed toward textile recycling.",
    Icon: Recycle,
    accentBg: "bg-recycle/10 text-recycle",
  },
];

const whyItems = [
  {
    title: "Every Garment Is Accepted",
    description:
      "ReWear AI never rejects clothing based on condition. Our assessment guides how each item should be handled next, not whether you can submit it.",
    Icon: CheckCircle2,
  },
  {
    title: "Honest, Transparent AI",
    description:
      "Uncertain predictions are routed to manual review rather than forced into a guess, and we never fabricate model confidence or results.",
    Icon: ShieldCheck,
  },
  {
    title: "Designed for Less Textile Waste",
    description:
      "By separating wearable, repairable, and recyclable garments early, ReWear AI helps keep usable fibers circulating longer.",
    Icon: Leaf,
  },
  {
    title: "Simple, No-Account Flow",
    description:
      "No passwords or account registration required—just enter your contact info, upload a photo, and review your clothing assessment.",
    Icon: Sparkles,
  },
];

export default function LandingPage() {
  return (
    <div>
      {/* Hero section */}
      <section className="border-b border-charcoal/10 bg-offwhite">
        <div className="section py-10 sm:py-16 lg:py-24">
          <div className="grid items-center gap-8 sm:gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-2 rounded-full border border-forest/20 bg-white px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-forest sm:px-4 sm:text-xs">
                <Leaf className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                AI-Powered Clothing Assessment
              </span>

              <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-charcoal sm:mt-5 sm:text-4xl lg:text-5xl">
                Give Your Clothes a{" "}
                <span className="text-forest">Second Chance.</span>
              </h1>

              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted sm:mt-5 sm:text-lg">
                ReWear AI analyzes photos of unwanted or used clothing to assess
                visible physical condition and recommend the right next
                step—whether to donate, repair, or recycle.
              </p>

              {/* Visual process summary */}
              <div className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-2xl border border-charcoal/10 bg-white px-3.5 py-3 text-xs font-medium text-charcoal shadow-card sm:mt-7 sm:inline-flex sm:px-4 sm:text-sm">
                <span>Upload Clothing</span>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 text-forest sm:h-4 sm:w-4"
                  aria-hidden="true"
                />
                <span>AI Analysis</span>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 text-forest sm:h-4 sm:w-4"
                  aria-hidden="true"
                />
                <span className="font-heading font-semibold text-forest">
                  DONATE / REPAIR / RECYCLE
                </span>
              </div>

              <div className="mt-6 flex flex-col items-stretch gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center">
                <Link to="/pickup-information" className="btn-primary w-full sm:w-auto">
                  Start Clothing Assessment
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link to="/about" className="btn-secondary w-full sm:w-auto">
                  Learn How It Works
                </Link>
              </div>
            </div>

            {/* Right-hand overview card */}
            <div className="lg:col-span-5">
              <div className="card border border-charcoal/10 p-5 sm:p-8">
                <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
                  Three Clear Pathways
                </p>
                <h2 className="mt-2 text-lg font-bold text-charcoal sm:text-xl">
                  Every Item Has a Next Step
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Regardless of wear or tear, ReWear AI accepts every submitted
                  garment for assessment and categorizes it responsibly.
                </p>

                <div className="mt-5 space-y-2.5 sm:mt-6 sm:space-y-3">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-offwhite/80 px-3.5 py-3 sm:px-4">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-muted sm:text-xs">
                        Condition: GOOD
                      </p>
                      <p className="text-sm font-semibold text-charcoal">
                        Wearable &amp; clean
                      </p>
                    </div>
                    <CategoryBadge category="DONATE" />
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl bg-offwhite/80 px-3.5 py-3 sm:px-4">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-muted sm:text-xs">
                        Condition: MINOR DAMAGE
                      </p>
                      <p className="text-sm font-semibold text-charcoal">
                        Small holes, loose seams
                      </p>
                    </div>
                    <CategoryBadge category="REPAIR" />
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl bg-offwhite/80 px-3.5 py-3 sm:px-4">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-muted sm:text-xs">
                        Condition: SEVERE DAMAGE
                      </p>
                      <p className="text-sm font-semibold text-charcoal">
                        Heavily torn or worn out
                      </p>
                    </div>
                    <CategoryBadge category="RECYCLE" />
                  </div>
                </div>

                <p className="mt-5 rounded-xl border border-beige/60 bg-beige/15 px-4 py-3 text-xs leading-relaxed text-charcoal">
                  If an image is unclear or model confidence is low, the item is
                  honestly marked{" "}
                  <strong className="font-semibold">NEEDS MANUAL REVIEW</strong>{" "}
                  instead of guessing.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Project Introduction */}
      <section className="bg-white">
        <div className="section py-12 sm:py-20">
          <div className="mx-auto max-w-3xl text-center">
            <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
              What Is ReWear AI?
            </p>
            <h2 className="mt-2 text-2xl font-bold text-charcoal sm:text-3xl">
              Smarter Sorting Before Clothes Leave Your Closet
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-muted sm:text-base">
              Many unwanted garments end up discarded simply because it is hard
              to decide whether they are still fit for donation, worth
              repairing, or ready for textile recycling. ReWear AI pairs
              computer vision with a simple collection workflow so every piece
              of clothing is assessed fairly and directed to the right pathway.
            </p>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="bg-offwhite">
        <div className="section py-12 sm:py-20">
          <div className="max-w-2xl">
            <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
              How It Works
            </p>
            <h2 className="mt-2 text-2xl font-bold text-charcoal sm:text-3xl">
              From Photo to Action in Three Simple Steps
            </h2>
          </div>

          <div className="mt-8 grid gap-4 sm:mt-10 sm:gap-6 md:grid-cols-3">
            {howItWorksSteps.map(({ step, title, description, Icon }) => (
              <div
                key={step}
                className="card flex flex-col border border-charcoal/5 p-5 sm:p-7"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest/10 text-forest">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="font-heading text-sm font-bold text-beige">
                    STEP {step}
                  </span>
                </div>
                <h3 className="mt-5 text-lg font-bold text-charcoal">
                  {title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Three Clothing Categories */}
      <section className="bg-white">
        <div className="section py-12 sm:py-20">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
                Classification Categories
              </p>
              <h2 className="mt-2 text-2xl font-bold text-charcoal sm:text-3xl">
                Three Primary Management Outcomes
              </h2>
            </div>
            <p className="max-w-md text-sm text-muted">
              Every submitted garment is accepted for assessment. The category
              determines its recommended next step—never rejection.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:mt-10 sm:gap-6 md:grid-cols-3">
            {categories.map(
              ({ condition, category, summary, detail, Icon, accentBg }) => (
                <article
                  key={condition}
                  className="flex flex-col rounded-2xl border border-charcoal/10 bg-offwhite/50 p-5 sm:p-7"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-xl ${accentBg}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <CategoryBadge category={category} />
                  </div>
                  <p className="mt-5 font-heading text-xs font-semibold uppercase tracking-wider text-muted">
                    Condition: {condition.replace("_", " ")}
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-charcoal">
                    {summary}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    {detail}
                  </p>
                </article>
              ),
            )}
          </div>
        </div>
      </section>

      {/* Why ReWear AI */}
      <section className="bg-offwhite">
        <div className="section py-12 sm:py-20">
          <div className="max-w-2xl">
            <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
              Why ReWear AI
            </p>
            <h2 className="mt-2 text-2xl font-bold text-charcoal sm:text-3xl">
              Built Around Practical Sustainability &amp; Honest AI
            </h2>
          </div>

          <div className="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-6">
            {whyItems.map(({ title, description, Icon }) => (
              <div
                key={title}
                className="card flex gap-3.5 border border-charcoal/5 p-5 sm:gap-4 sm:p-6"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-forest text-offwhite">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-charcoal">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    {description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Call to Action */}
      <section className="bg-white">
        <div className="section py-12 sm:py-20">
          <div className="rounded-2xl bg-forest px-5 py-9 text-center text-offwhite shadow-soft sm:px-12 sm:py-12">
            <h2 className="text-xl font-bold sm:text-3xl">
              Ready to Assess Your Unwanted Clothing?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-offwhite/80 sm:text-base">
              Enter your collection contact details and upload a photo of your
              garment. Every clothing item is accepted for assessment.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:mt-7 sm:flex-row sm:flex-wrap">
              <Link
                to="/pickup-information"
                className="btn w-full bg-beige text-charcoal hover:bg-beige/90 sm:w-auto"
              >
                Begin Assessment
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/analyze"
                className="btn w-full border border-offwhite/30 text-offwhite hover:bg-offwhite/10 sm:w-auto"
              >
                Go Directly to Upload
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
