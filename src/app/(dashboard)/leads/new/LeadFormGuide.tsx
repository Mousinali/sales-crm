"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import { EMAIL_MESSAGE, GST_MESSAGE, PHONE_MESSAGE, PINCODE_MESSAGE, URL_MESSAGE, WEBSITE_MESSAGE } from "@/lib/validation";

type GuideField = { name: string; required?: boolean; hint?: string };

// Mirrors NewLeadForm's requiredFields + leadFieldChecks; the format hints are
// the very messages the form shows, so the guide can't drift from the checks.
const GUIDE: { step: string; about: string; fields: GuideField[] }[] = [
  {
    step: "Company",
    about: "Who the lead is.",
    fields: [
      { name: "Company", required: true, hint: "The business name. Used to spot duplicate leads." },
      { name: "Industry type" },
      { name: "Business type" },
    ],
  },
  {
    step: "Address",
    about: "Where they are.",
    fields: [
      { name: "Address, State, Country", hint: "Country defaults to India." },
      { name: "Pincode", hint: PINCODE_MESSAGE },
      { name: "GST number", hint: GST_MESSAGE },
    ],
  },
  {
    step: "Contact",
    about: "Who to talk to.",
    fields: [
      { name: "Phone", required: true, hint: PHONE_MESSAGE },
      { name: "Contact person, Designation" },
      { name: "WhatsApp number", hint: PHONE_MESSAGE },
      { name: "Company email", hint: EMAIL_MESSAGE },
      { name: "Website", hint: WEBSITE_MESSAGE },
    ],
  },
  {
    step: "Opportunity",
    about: "What they want.",
    fields: [
      { name: "Service interested", required: true, hint: "Pick at least one service." },
      { name: "Estimated budget, Budget type", hint: "Counts towards the lead's value on the Leads page." },
      { name: "Lead source, Priority, Remarks" },
      { name: "Social links", hint: URL_MESSAGE },
    ],
  },
];

export default function LeadFormGuide() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
      >
        <i className="ri-question-line text-brand-600" aria-hidden="true" />
        How to fill
      </button>

      {open && (
        <Modal title="How to add a lead" onClose={() => setOpen(false)} maxWidth="max-w-4xl">
          {/* The must-haves first, so nobody has to read the whole guide to find them. */}
          <div className="rounded-lg border border-brand-100 bg-brand-50/60 p-4">
            <p className="text-sm text-zinc-700">
              Only <strong className="text-zinc-900">3 fields are mandatory</strong>. Everything else is optional, but anything
              you fill in must be in the right format.
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {GUIDE.flatMap((section, index) =>
                section.fields
                  .filter((field) => field.required)
                  .map((field) => (
                    <li key={field.name} className="flex items-center gap-2 rounded-full border border-red-200 bg-white px-3 py-1 text-sm">
                      <i className="ri-checkbox-circle-fill text-red-600" aria-hidden="true" />
                      <span className="font-medium text-zinc-900">{field.name}</span>
                      <span className="text-xs text-zinc-500">Step {index + 1}</span>
                    </li>
                  )),
              )}
            </ul>
          </div>

          <ol className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {GUIDE.map((section, index) => (
              <li key={section.step} className="rounded-lg border border-zinc-200 p-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">{section.step}</p>
                    <p className="text-xs text-zinc-500">{section.about}</p>
                  </div>
                </div>
                <ul className="mt-3 flex flex-col divide-y divide-zinc-100">
                  {section.fields.map((field) => (
                    <li key={field.name} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="text-sm text-zinc-800">{field.name}</p>
                        {field.hint && <p className="mt-0.5 text-xs text-zinc-500">{field.hint}</p>}
                      </div>
                      {field.required ? (
                        <span className="shrink-0 rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">Required</span>
                      ) : (
                        <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] text-zinc-500">Optional</span>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>

          <div className="mt-4 flex flex-col gap-3 border-t border-zinc-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 text-xs text-zinc-600">
              <i className="ri-lightbulb-line mt-px text-amber-500" aria-hidden="true" />
              <span>
                <strong>Next</strong> only checks the step you are on. If something is missing when you save, the form jumps
                straight to that field.
              </span>
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="w-full shrink-0 rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 sm:w-auto"
            >
              Got it
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
