import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Info, MapPin, Mail, Phone, User } from "lucide-react";
import StepIndicator from "../components/StepIndicator";
import { useSubmission } from "../context/SubmissionContext";
import type { PickupErrors, PickupInformation } from "../types/pickup";
import { hasErrors, validatePickup } from "../utils/validation";

export default function PickupInformationPage() {
  const navigate = useNavigate();
  const { pickupInfo, setPickupInfo } = useSubmission();

  const [form, setForm] = useState<PickupInformation>(pickupInfo);
  const [errors, setErrors] = useState<PickupErrors>({});
  const [submittedOnce, setSubmittedOnce] = useState(false);

  const handleChange = (
    field: keyof PickupInformation,
    value: string,
  ) => {
    const next = { ...form, [field]: value };
    setForm(next);
    if (submittedOnce) {
      setErrors(validatePickup(next));
    } else if (errors[field]) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmittedOnce(true);

    const trimmed: PickupInformation = {
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      whatsapp: form.whatsapp.trim(),
      address: form.address.trim(),
    };

    const nextErrors = validatePickup(trimmed);
    setErrors(nextErrors);

    if (hasErrors(nextErrors)) {
      return;
    }

    setPickupInfo(trimmed);
    navigate("/analyze");
  };

  return (
    <section className="section py-6 sm:py-12 lg:py-16">
      <StepIndicator currentStep={1} />

      <div className="mx-auto max-w-2xl">
        <div className="text-center">
          <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
            Step 1 of 3
          </p>
          <h1 className="mt-1.5 text-2xl font-bold text-charcoal sm:mt-2 sm:text-4xl">
            Clothing Pickup Information
          </h1>
          <p className="mt-2.5 text-xs leading-relaxed text-muted sm:mt-3 sm:text-base">
            Provide your contact details for the clothing collection summary.
            This is not an account signup—no password or login is required.
          </p>
        </div>

        {/* Honest MVP session-state disclosure */}
        <div
          role="note"
          className="mt-5 flex gap-3 rounded-2xl border border-beige bg-beige/20 p-3.5 text-xs text-charcoal sm:mt-6 sm:p-4 sm:text-sm"
        >
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-forest sm:h-5 sm:w-5"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            <strong className="font-semibold">MVP Notice:</strong> Your details
            are kept only in temporary browser session state to display on your
            result summary. They are not permanently saved in a database and do
            not schedule or confirm an actual pickup yet. Actual pickup
            coordination requires a future backend submission system.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="card mt-5 border border-charcoal/10 p-4 sm:mt-6 sm:p-8"
        >
          <div className="space-y-5">
            {/* Full Name */}
            <div>
              <label
                htmlFor="fullName"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
              >
                <User className="h-4 w-4 text-forest" aria-hidden="true" />
                Full Name
              </label>
              <input
                id="fullName"
                name="fullName"
                type="text"
                autoComplete="name"
                placeholder="e.g., Nadia Pratama"
                value={form.fullName}
                onChange={(e) => handleChange("fullName", e.target.value)}
                aria-invalid={Boolean(errors.fullName)}
                aria-describedby={errors.fullName ? "fullName-error" : undefined}
                className={`input-field ${errors.fullName ? "input-error" : ""}`}
              />
              {errors.fullName && (
                <p
                  id="fullName-error"
                  role="alert"
                  className="mt-1.5 text-xs font-medium text-recycle"
                >
                  {errors.fullName}
                </p>
              )}
            </div>

            {/* Email */}
            <div>
              <label
                htmlFor="email"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
              >
                <Mail className="h-4 w-4 text-forest" aria-hidden="true" />
                Email Address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="e.g., nadia@example.com"
                value={form.email}
                onChange={(e) => handleChange("email", e.target.value)}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? "email-error" : undefined}
                className={`input-field ${errors.email ? "input-error" : ""}`}
              />
              {errors.email && (
                <p
                  id="email-error"
                  role="alert"
                  className="mt-1.5 text-xs font-medium text-recycle"
                >
                  {errors.email}
                </p>
              )}
            </div>

            {/* WhatsApp Number */}
            <div>
              <label
                htmlFor="whatsapp"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
              >
                <Phone className="h-4 w-4 text-forest" aria-hidden="true" />
                WhatsApp Number
              </label>
              <input
                id="whatsapp"
                name="whatsapp"
                type="tel"
                autoComplete="tel"
                placeholder="e.g., 081234567890 or +62 812-3456-7890"
                value={form.whatsapp}
                onChange={(e) => handleChange("whatsapp", e.target.value)}
                aria-invalid={Boolean(errors.whatsapp)}
                aria-describedby={
                  errors.whatsapp ? "whatsapp-error" : "whatsapp-hint"
                }
                className={`input-field ${errors.whatsapp ? "input-error" : ""}`}
              />
              {errors.whatsapp ? (
                <p
                  id="whatsapp-error"
                  role="alert"
                  className="mt-1.5 text-xs font-medium text-recycle"
                >
                  {errors.whatsapp}
                </p>
              ) : (
                <p id="whatsapp-hint" className="mt-1.5 text-xs text-muted">
                  Use an Indonesian mobile number starting with 08 or +628.
                </p>
              )}
            </div>

            {/* Home Address */}
            <div>
              <label
                htmlFor="address"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
              >
                <MapPin className="h-4 w-4 text-forest" aria-hidden="true" />
                Home Address
              </label>
              <textarea
                id="address"
                name="address"
                rows={3}
                autoComplete="street-address"
                placeholder="Street name, house/apartment number, district, city, and postal code"
                value={form.address}
                onChange={(e) => handleChange("address", e.target.value)}
                aria-invalid={Boolean(errors.address)}
                aria-describedby={errors.address ? "address-error" : undefined}
                className={`input-field resize-y ${errors.address ? "input-error" : ""}`}
              />
              {errors.address && (
                <p
                  id="address-error"
                  role="alert"
                  className="mt-1.5 text-xs font-medium text-recycle"
                >
                  {errors.address}
                </p>
              )}
            </div>
          </div>

          <div className="mt-8 flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
            <p className="text-xs text-muted">
              Next step: upload a photo of your clothing item.
            </p>
            <button type="submit" className="btn-primary w-full sm:w-auto">
              Continue to Upload
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
