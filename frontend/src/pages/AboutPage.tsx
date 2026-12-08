import { Link } from "react-router-dom";
import {
  ArrowRight,
  Compass,
  Cpu,
  HeartHandshake,
  HelpCircle,
  Leaf,
  Recycle,
  Wrench,
} from "lucide-react";
import CategoryBadge from "../components/CategoryBadge";

export default function AboutPage() {
  return (
    <div>
      {/* Header */}
      <section className="border-b border-charcoal/10 bg-offwhite">
        <div className="section py-10 sm:py-16 lg:py-20">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-forest/20 bg-white px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-forest sm:px-4 sm:text-xs">
              <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
              About ReWear AI
            </span>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-charcoal sm:text-4xl lg:text-5xl">
              Technology Built to Give Everyday Clothing a Longer Life
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-muted sm:text-lg">
              ReWear AI is an AI-powered clothing condition classification and
              collection platform designed to make responsible garment sorting
              simple, transparent, and inclusive.
            </p>
          </div>
        </div>
      </section>

      {/* Purpose & Waste Problem */}
      <section className="bg-white">
        <div className="section py-10 sm:py-16 lg:py-20">
          <div className="grid gap-5 sm:gap-8 md:grid-cols-2">
            <div className="rounded-2xl border border-charcoal/10 bg-offwhite/50 p-5 sm:p-7">
              <h2 className="text-xl font-bold text-charcoal">
                Our Purpose
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                Deciding what to do with unwanted clothes often creates
                friction—people worry an item is too worn to donate or too small
                a defect to throw away. ReWear AI removes that hesitation by
                accepting every clothing item for assessment and using computer
                vision to recommend the right next step.
              </p>
            </div>

            <div className="rounded-2xl border border-charcoal/10 bg-offwhite/50 p-5 sm:p-7">
              <h2 className="text-xl font-bold text-charcoal">
                The Clothing Waste Problem
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                Fast turnover in everyday wardrobes sends large volumes of
                wearable, mended-ready, and recyclable textiles into landfills
                every year. Sorting garments accurately by physical condition is
                a practical first step toward keeping usable clothes in
                circulation and directing severely damaged fabrics to recycling.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How the AI Works */}
      <section className="bg-offwhite">
        <div className="section py-10 sm:py-16 lg:py-20">
          <div className="card border border-charcoal/10 p-5 sm:p-8 lg:p-10">
            <div className="flex items-center gap-3 text-forest">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-forest text-offwhite">
                <Cpu className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="text-2xl font-bold text-charcoal">
                How the AI Works
              </h2>
            </div>

            <div className="mt-6 grid gap-6 md:grid-cols-3">
              <div>
                <h3 className="text-base font-bold text-charcoal">
                  1. Image Validation &amp; Preprocessing
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Uploaded photos (JPG, PNG, or WEBP up to 5 MB) are verified
                  for file integrity using Pillow, converted to RGB, resized to
                  224&times;224 pixels, and normalized to match training
                  preprocessing.
                </p>
              </div>
              <div>
                <h3 className="text-base font-bold text-charcoal">
                  2. Transfer-Learning Vision Model
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  ReWear AI uses a PyTorch image classifier with MobileNetV2 as
                  its initial baseline backbone to estimate probabilities across
                  three physical condition classes: Good, Minor Damage, and
                  Severe Damage.
                </p>
              </div>
              <div>
                <h3 className="text-base font-bold text-charcoal">
                  3. Deterministic Mapping &amp; Safety
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Confident predictions map deterministically to DONATE, REPAIR,
                  or RECYCLE. If model confidence falls below the threshold, the
                  item is assigned{" "}
                  <strong className="font-semibold text-charcoal">
                    NEEDS MANUAL REVIEW
                  </strong>{" "}
                  rather than forcing an uncertain guess.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Meaning of Categories */}
      <section className="bg-white">
        <div className="section py-10 sm:py-16 lg:py-20">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold text-charcoal sm:text-3xl">
              Understanding the Categories
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Every submitted garment is accepted for assessment. These
              categories describe the recommended management pathway based on
              visible physical condition.
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-charcoal/10 bg-offwhite/50 p-6">
              <div className="flex items-center justify-between gap-2">
                <HeartHandshake
                  className="h-5 w-5 text-donate"
                  aria-hidden="true"
                />
                <CategoryBadge category="DONATE" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-charcoal">
                GOOD &rarr; DONATE
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Clothing appears clean, intact, and wearable without notable
                structural damage. Best suited for reuse through donation.
              </p>
            </div>

            <div className="rounded-2xl border border-charcoal/10 bg-offwhite/50 p-6">
              <div className="flex items-center justify-between gap-2">
                <Wrench className="h-5 w-5 text-repair" aria-hidden="true" />
                <CategoryBadge category="REPAIR" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-charcoal">
                MINOR DAMAGE &rarr; REPAIR
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Clothing shows localized, fixable flaws such as small holes,
                loose stitching, missing buttons, or minor tears that can be
                repaired to extend its wearable life.
              </p>
            </div>

            <div className="rounded-2xl border border-charcoal/10 bg-offwhite/50 p-6">
              <div className="flex items-center justify-between gap-2">
                <Recycle
                  className="h-5 w-5 text-recycle"
                  aria-hidden="true"
                />
                <CategoryBadge category="RECYCLE" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-charcoal">
                SEVERE DAMAGE &rarr; RECYCLE
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Clothing has extensive damage or heavy degradation making normal
                wear or practical repair unlikely. Directed toward textile
                recycling assessment so materials do not go to waste.
              </p>
            </div>

            <div className="rounded-2xl border border-charcoal/10 bg-offwhite/50 p-6">
              <div className="flex items-center justify-between gap-2">
                <HelpCircle
                  className="h-5 w-5 text-charcoal"
                  aria-hidden="true"
                />
                <CategoryBadge category="NEEDS_MANUAL_REVIEW" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-charcoal">
                UNCERTAIN &rarr; NEEDS MANUAL REVIEW
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                An exceptional status used when lighting, angle, or visual
                ambiguity keeps model confidence below the threshold. The item
                is still accepted and flagged for human review or a clearer
                photo.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Future Vision */}
      <section className="bg-offwhite">
        <div className="section py-10 sm:py-16 lg:py-20">
          <div className="card border border-charcoal/10 p-5 sm:p-8 lg:p-10">
            <div className="flex items-center gap-3 text-forest">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-beige/40 text-forest">
                <Compass className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="text-2xl font-bold text-charcoal">
                Future Vision
              </h2>
            </div>

            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted sm:text-base">
              This MVP establishes the web experience, image validation
              pipeline, and model inference architecture without claiming
              existing logistics operations or external partnerships. Looking
              ahead, ReWear AI aims to evolve step by step:
            </p>

            <ul className="mt-5 grid gap-3 text-sm text-charcoal sm:grid-cols-2">
              <li className="rounded-xl bg-offwhite/80 px-4 py-3">
                Training and evaluating a dedicated PyTorch clothing-condition
                classifier on curated, leak-free data.
              </li>
              <li className="rounded-xl bg-offwhite/80 px-4 py-3">
                Adding a dedicated backend submission and scheduling workflow
                for verified pickup coordination.
              </li>
              <li className="rounded-xl bg-offwhite/80 px-4 py-3">
                Expanding multi-angle photo guidance to reduce ambiguous
                classifications.
              </li>
              <li className="rounded-xl bg-offwhite/80 px-4 py-3">
                Collaborating with future community donation, tailoring, and
                textile recycling initiatives once operations launch.
              </li>
            </ul>

            <div className="mt-7 sm:mt-8">
              <Link to="/pickup-information" className="btn-primary w-full text-sm sm:w-auto">
                Try the Assessment Flow
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
