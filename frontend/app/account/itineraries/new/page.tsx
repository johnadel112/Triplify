"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormField } from "@/components/form-field";
import { ProtectedRoute } from "@/components/protected-route";
import {
  Breadcrumbs,
  Button,
  Checkbox,
  Notice,
  PageContainer,
  Textarea,
} from "@/components/ui";
import { ApiError } from "@/lib/api";
import { itinerariesApi } from "@/lib/itineraries";

export default function NewItineraryPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [countriesRaw, setCountriesRaw] = useState("");
  const [startDate, setStartDate] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError("");
    setFieldErrors({});

    const countries = countriesRaw
      .split(",")
      .map((code) => code.trim().toUpperCase())
      .filter(Boolean);

    if (!title.trim()) {
      setFieldErrors({ title: "Title is required." });
      return;
    }
    if (title.trim().length > 100) {
      setFieldErrors({ title: "Title must be 100 characters or fewer." });
      return;
    }
    if (countries.length === 0) {
      setFieldErrors({
        countries: "Enter at least one country code (e.g., FR, GB).",
      });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate.trim())) {
      setFieldErrors({
        startDate: "Start date must be in YYYY-MM-DD format.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const created = await itinerariesApi.create({
        title: title.trim(),
        countries,
        startDate: startDate.trim(),
        description: description.trim() || undefined,
        isPublic,
      });
      router.replace(`/account/itineraries/${created._id}`);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.fields) setFieldErrors(err.fields);
      } else {
        setError("Could not create itinerary.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ProtectedRoute roles={["USER", "ADMIN"]}>
      <PageContainer>
        <Breadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "My account", href: "/account" },
            { label: "My itineraries", href: "/account/itineraries" },
            { label: "New itinerary" },
          ]}
        />

        <h1>Create itinerary</h1>
        <p>
          Start with a trip title, country codes, and start date. You can add
          days, activities, budgets, and flight/hotel searches next.
        </p>

        <Notice error>{error}</Notice>

        <form onSubmit={(e) => void handleSubmit(e)} className="stack">
          <FormField
            label="Trip title"
            name="title"
            maxLength={100}
            required
            placeholder="Summer Trip to Europe"
            value={title}
            error={fieldErrors.title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <FormField
            label="Country codes (comma-separated)"
            name="countries"
            required
            hint="Example: FR, GB or EG"
            placeholder="FR, GB"
            value={countriesRaw}
            error={fieldErrors.countries}
            onChange={(e) => setCountriesRaw(e.target.value)}
          />

          <FormField
            label="Start date (YYYY-MM-DD)"
            name="startDate"
            type="date"
            required
            value={startDate}
            error={fieldErrors.startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />

          <Textarea
            label="Description (optional)"
            name="description"
            maxLength={2000}
            placeholder="Highlights, pace, or trip notes..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <Checkbox
            label="Make this itinerary public so other travelers can discover and clone it"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
          />

          <div className="actions">
            <Button type="submit" disabled={submitting}>
              {submitting ? "Creating..." : "Create itinerary"}
            </Button>
            <Button
              type="button"
              disabled={submitting}
              onClick={() => router.back()}
            >
              Cancel
            </Button>
          </div>
        </form>
      </PageContainer>
    </ProtectedRoute>
  );
}