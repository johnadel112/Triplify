"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { FormField } from "@/components/form-field";
import {
  Badge,
  Breadcrumbs,
  Button,
  EmptyState,
  Notice,
  PageContainer,
  Pagination,
  Select,
  Skeleton,
} from "@/components/ui";
import { ApiError } from "@/lib/api";
import {
  itinerariesApi,
  type Itinerary,
  type PublicItinerarySearchParams,
} from "@/lib/itineraries";

export default function PublicItinerariesPage() {
  const { user } = useAuth();
  const router = useRouter();

  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [minDays, setMinDays] = useState("");
  const [maxDays, setMaxDays] = useState("");
  const [sortBy, setSortBy] =
    useState<NonNullable<PublicItinerarySearchParams["sortBy"]>>("newest");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<Itinerary[]>([]);
  const [pageCount, setPageCount] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cloningId, setCloningId] = useState<string | null>(null);

  const runSearch = useCallback(
    async (targetPage: number, signal?: AbortSignal) => {
      setLoading(true);
      setError("");
      try {
        const res = await itinerariesApi.searchPublic(
          {
            q: q.trim() || undefined,
            country: country.trim().toUpperCase() || undefined,
            city: city.trim().toLowerCase() || undefined,
            minDays: minDays.trim() ? Number(minDays) : undefined,
            maxDays: maxDays.trim() ? Number(maxDays) : undefined,
            sortBy,
            page: targetPage,
            limit: 10,
          },
          signal,
        );
        if (!signal?.aborted) {
          setItems(res.items ?? []);
          setPageCount(Math.max(1, res.pageCount ?? 1));
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Could not load public itineraries.",
          );
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [q, country, city, minDays, maxDays, sortBy],
  );

  useEffect(() => {
    const controller = new AbortController();
    void runSearch(page, controller.signal);
    return () => controller.abort();
  }, [page, runSearch]);

  function handleFilterSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPage(1);
    void runSearch(1);
  }

  async function handleQuickClone(id: string) {
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(`/itineraries/${id}`)}`);
      return;
    }
    if (cloningId) return;
    setCloningId(id);
    setError("");
    try {
      const cloned = await itinerariesApi.clone(id);
      router.push(`/account/itineraries/${cloned._id}`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not clone itinerary.",
      );
    } finally {
      setCloningId(null);
    }
  }

  return (
    <PageContainer>
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Public itineraries" },
        ]}
      />

      <div className="page-header">
        <div>
          <h1>Explore public itineraries</h1>
          <p>
            Discover multi-day trips shared by travelers and clone them to
            customize your own plan.
          </p>
        </div>
        {user && (
          <Link href="/account/itineraries" className="button">
            My itineraries
          </Link>
        )}
      </div>

      <form onSubmit={handleFilterSubmit} className="actions">
        <FormField
          label="Keyword"
          name="q"
          placeholder="Europe, museums..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <FormField
          label="Country code"
          name="country"
          maxLength={3}
          placeholder="FR"
          value={country}
          onChange={(e) => setCountry(e.target.value.toUpperCase())}
        />
        <FormField
          label="City code"
          name="city"
          placeholder="paris"
          value={city}
          onChange={(e) => setCity(e.target.value)}
        />
        <FormField
          label="Min days"
          name="minDays"
          type="number"
          min={1}
          value={minDays}
          onChange={(e) => setMinDays(e.target.value)}
        />
        <FormField
          label="Max days"
          name="maxDays"
          type="number"
          min={1}
          value={maxDays}
          onChange={(e) => setMaxDays(e.target.value)}
        />
        <Select
          label="Sort by"
          value={sortBy}
          onChange={(e) =>
            setSortBy(
              e.target.value as NonNullable<
                PublicItinerarySearchParams["sortBy"]
              >,
            )
          }
        >
          <option value="newest">Newest</option>
          <option value="duration">Duration</option>
          <option value="startDate">Start date</option>
          <option value="title">Title</option>
        </Select>
        <Button type="submit" disabled={loading}>
          Search
        </Button>
      </form>

      <Notice error>{error}</Notice>

      {loading ? (
        <Skeleton />
      ) : items.length === 0 ? (
        <EmptyState>
          No public itineraries match your filters right now.
        </EmptyState>
      ) : (
        <>
          <div className="stack">
            {items.map((item) => (
              <article key={item._id} className="card">
                <div className="card-header">
                  <div>
                    <h2>
                      <Link href={`/itineraries/${item._id}`}>
                        {item.title}
                      </Link>
                    </h2>
                    <p>
                      Starts {item.startDate} · {item.days.length}{" "}
                      {item.days.length === 1 ? "day" : "days"}
                      {item.countries.length > 0
                        ? ` · ${item.countries.join(", ")}`
                        : ""}
                    </p>
                  </div>
                  <Badge>Public</Badge>
                </div>

                {item.description && <p>{item.description}</p>}

                <div className="actions">
                  <Link href={`/itineraries/${item._id}`} className="button">
                    View itinerary
                  </Link>
                  <Button
                    type="button"
                    disabled={cloningId === item._id}
                    onClick={() => void handleQuickClone(item._id)}
                  >
                    {cloningId === item._id
                      ? "Cloning..."
                      : user
                        ? "Clone to my trips"
                        : "Sign in to clone"}
                  </Button>
                </div>
              </article>
            ))}
          </div>

          <Pagination
            page={page}
            pageCount={pageCount}
            disabled={loading}
            onChange={(nextPage) => setPage(nextPage)}
          />
        </>
      )}
    </PageContainer>
  );
}