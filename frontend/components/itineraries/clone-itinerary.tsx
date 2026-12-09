"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { FormField } from "@/components/form-field";
import { Button, Notice } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { itinerariesApi } from "@/lib/itineraries";

/** ITN-21: copy a public itinerary into the signed-in traveler's own list. */
export function CloneItinerary({
  itineraryId,
  title,
  startDate,
}: {
  itineraryId: string;
  title: string;
  startDate: string;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [cloneTitle, setCloneTitle] = useState(`${title} (Copy)`.slice(0, 100));
  const [cloneStartDate, setCloneStartDate] = useState(startDate);
  const [cloning, setCloning] = useState(false);
  const [error, setError] = useState("");

  async function handleClone(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(`/itineraries/${itineraryId}`)}`);
      return;
    }
    if (cloning) return;
    setCloning(true);
    setError("");
    try {
      const cloned = await itinerariesApi.clone(itineraryId, {
        title: cloneTitle.trim() || undefined,
        startDate: cloneStartDate.trim() || undefined,
      });
      router.push(`/account/itineraries/${cloned._id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not clone itinerary.");
    } finally {
      setCloning(false);
    }
  }

  return (
    <>
      <Notice error>{error}</Notice>
      <form onSubmit={(e) => void handleClone(e)} className="actions">
        <FormField
          label="Cloned title"
          name="cloneTitle"
          maxLength={100}
          value={cloneTitle}
          onChange={(e) => setCloneTitle(e.target.value)}
        />
        <FormField
          label="New start date"
          name="cloneStartDate"
          type="date"
          value={cloneStartDate}
          onChange={(e) => setCloneStartDate(e.target.value)}
        />
        <Button type="submit" disabled={cloning}>
          {cloning ? "Cloning..." : user ? "Clone into my itineraries" : "Sign in to clone"}
        </Button>
      </form>
    </>
  );
}
