"use client";

import { useState } from "react";
import { InfoRow } from "@/components/ui/InfoCard";
import Modal from "@/components/ui/Modal";

/** Address row whose truncated text opens in a modal, with Google Maps directions. */
export default function AddressInfoRow({ address }: { address: string | null }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <InfoRow
        icon="ri-map-pin-line"
        iconClass="bg-violet-100 text-violet-600"
        label="Address"
        copyText={address}
        action={
          address && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="View full address"
              className="shrink-0 rounded p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
            >
              <i className="ri-eye-line text-sm" aria-hidden="true" />
            </button>
          )
        }
      >
        {address ?? "—"}
      </InfoRow>
      {open && address && (
        <Modal title="Address" onClose={() => setOpen(false)}>
          <p className="mb-5 break-words text-sm text-zinc-700">{address}</p>
          <div className="flex justify-end">
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-400 focus:ring-offset-2"
            >
              <i className="ri-direction-line" aria-hidden="true" />
              Get directions
            </a>
          </div>
        </Modal>
      )}
    </>
  );
}
