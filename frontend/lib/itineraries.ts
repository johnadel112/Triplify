import { apiRequest, jsonBody } from "./api";

export type BudgetCategory =
  | "FOOD"
  | "ACCOMMODATION"
  | "IN_CITY_TRANSPORT"
  | "ACTIVITIES";

export type TransportType =
  | "FLIGHT"
  | "TRAIN"
  | "BUS"
  | "CAR"
  | "FERRY"
  | "OTHER";

export interface ActivityImage {
  _id: string;
  url: string;
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  uploadedAt?: string;
}

export interface Activity {
  _id: string;
  title: string;
  description?: string;
  time?: string;
  location?: string;
  cost?: number;
  currency?: string;
  images: ActivityImage[];
}

export interface DayBudget {
  _id: string;
  category: BudgetCategory;
  amount: number;
  currency: string;
  description?: string;
}

export interface ItineraryDay {
  _id: string;
  dayNumber: number;
  date: string;
  cityCode: string;
  cityName?: string;
  theme?: string;
  activities: Activity[];
  budgets: DayBudget[];
}

export interface IntercityTransportCost {
  _id: string;
  fromCity: string;
  toCity: string;
  transportType: TransportType;
  departureDate?: string;
  cost: number;
  currency: string;
  bookingReference?: string;
  notes?: string;
}

export interface ClonedAttribution {
  itineraryId: string;
  originalAuthorId: string;
  originalAuthorName: string;
  clonedAt: string;
}

export interface CityGroup {
  cityCode: string;
  cityName?: string;
  startDay: number;
  endDay: number;
  startDate: string;
  endDate: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  dayIds: string[];
}

export interface Itinerary {
  _id: string;
  userId: string;
  title: string;
  countries: string[];
  startDate: string;
  description?: string;
  isPublic: boolean;
  hidden?: boolean;
  days: ItineraryDay[];
  transportCosts: IntercityTransportCost[];
  clonedFrom?: ClonedAttribution;
  cityGroups?: CityGroup[];
  createdAt: string;
  updatedAt: string;
}

/**
 * ITN-20: shape of one GET /itineraries/public/search result. The backend
 * returns a compact summary (`id`, `totalDays`), not the full document.
 */
export interface PublicItinerarySummary {
  id: string;
  title: string;
  countries: string[];
  startDate: string;
  description?: string;
  totalDays: number;
  cityGroups: CityGroup[];
  clonedFrom?: ClonedAttribution;
  createdAt: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageCount: number;
}

export interface ExchangeRateMeta {
  provider: string;
  base: string;
  date?: string;
  fetchedAt?: string;
  stale?: boolean;
}

/** Amounts per budget category, converted to the summary currency. */
export interface BudgetCategoryTotals {
  food: number;
  accommodation: number;
  inCityTransport: number;
  activities: number;
}

export interface BudgetSummaryDay {
  dayId: string;
  dayNumber: number;
  date: string;
  cityCode: string;
  cityName: string;
  subtotals: BudgetCategoryTotals & { dayTotal: number };
}

export interface BudgetSummaryTransport {
  id: string;
  fromCity: string;
  toCity: string;
  transportType: string;
  originalCost: number;
  originalCurrency: string;
  convertedCost: number;
}

/** GET /itineraries/:id/budget-summary (ITN-18/19). */
export interface BudgetSummaryResponse {
  itineraryId: string;
  targetCurrency: string;
  categorySubtotals: BudgetCategoryTotals;
  intercityTransportTotal: number;
  transportCosts: BudgetSummaryTransport[];
  days: BudgetSummaryDay[];
  overallTotal: number;
  exchangeRates?: ExchangeRateMeta | null;
}

export interface ItineraryHotelsResponse {
  cityGroups?: CityGroup[];
  selectedGroup?: CityGroup;
  hotels?: unknown[];
  [key: string]: unknown;
}

export interface ItineraryFlightsResponse {
  startDate?: string;
  endDate?: string;
  searches?: {
    destinationCity?: string;
    [key: string]: unknown;
  }[];
  flightSearch?: {
    origin: string;
    destinations: string[];
    date: string;
    returnDate?: string;
    roundTrip: boolean;
  };
  outbound?: unknown[];
  return?: unknown[];
  [key: string]: unknown;
}

/** ITN-05: the backend refuses a 61st day; the editor disables "Add day" at the cap. */
export const MAX_ITINERARY_DAYS = 60;

/** How many more days fit, never below zero. */
export function daysRemaining(dayCount: number) {
  return Math.max(0, MAX_ITINERARY_DAYS - dayCount);
}

export interface CreateItineraryInput {
  title: string;
  countries: string[];
  startDate: string;
  description?: string;
  isPublic?: boolean;
}

export interface UpdateItineraryInput {
  title?: string;
  countries?: string[];
  startDate?: string;
  description?: string;
  isPublic?: boolean;
}

export interface AddDayInput {
  cityCode: string;
  cityName?: string;
  theme?: string;
  dayNumber?: number;
}

export interface UpdateDayInput {
  cityCode?: string;
  cityName?: string;
  theme?: string;
}

export interface CreateActivityInput {
  title: string;
  description?: string;
  time?: string;
  location?: string;
  cost?: number;
  currency?: string;
}

export type UpdateActivityInput = Partial<CreateActivityInput>;

export interface CreateDayBudgetInput {
  category: BudgetCategory;
  amount: number;
  currency: string;
  description?: string;
}

export type UpdateDayBudgetInput = Partial<CreateDayBudgetInput>;

export interface CreateTransportCostInput {
  fromCity: string;
  toCity: string;
  transportType: TransportType;
  departureDate?: string;
  cost: number;
  currency: string;
  bookingReference?: string;
  notes?: string;
}

export type UpdateTransportCostInput = Partial<CreateTransportCostInput>;

export interface CloneItineraryInput {
  startDate?: string;
  title?: string;
}

export interface PublicItinerarySearchParams {
  q?: string;
  country?: string;
  city?: string;
  minDays?: number;
  maxDays?: number;
  sortBy?: "newest" | "duration" | "startDate" | "title";
  order?: "asc" | "desc";
  page?: number;
  limit?: number;
}

export interface ItineraryHotelsParams {
  cityGroupIndex?: number;
  guests?: number;
  rooms?: number;
}

export interface ItineraryFlightsParams {
  origin?: string;
  date?: string;
  roundTrip?: "true" | "false";
  returnDate?: string;
  cabinClass?: "economy" | "premiumEconomy" | "business" | "first";
  passengers?: number;
}

function toQueryString(params: object): string {
  const sp = new URLSearchParams();
  for (const [key, val] of Object.entries(params as Record<string, unknown>)) {
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      sp.set(key, String(val));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : "";
}

export const itinerariesApi = {
  // Public discovery & viewing
  searchPublic(params: PublicItinerarySearchParams = {}, signal?: AbortSignal) {
    return apiRequest<PaginatedResponse<PublicItinerarySummary>>(
      `/itineraries/public/search${toQueryString(params)}`,
      { signal },
    );
  },

  getPublicById(id: string, signal?: AbortSignal) {
    return apiRequest<Itinerary>(`/itineraries/public/${encodeURIComponent(id)}`, {
      signal,
    });
  },

  // User itineraries CRUD
  listMine(page = 1, signal?: AbortSignal) {
    return apiRequest<PaginatedResponse<Itinerary>>(
      `/itineraries${toQueryString({ page })}`,
      { signal },
    );
  },

  getById(id: string, signal?: AbortSignal) {
    return apiRequest<Itinerary>(`/itineraries/${encodeURIComponent(id)}`, {
      signal,
    });
  },

  create(input: CreateItineraryInput) {
    return apiRequest<Itinerary>("/itineraries", {
      method: "POST",
      ...jsonBody(input),
    });
  },

  update(id: string, input: UpdateItineraryInput) {
    return apiRequest<Itinerary>(`/itineraries/${encodeURIComponent(id)}`, {
      method: "PATCH",
      ...jsonBody(input),
    });
  },

  delete(id: string) {
    return apiRequest<void>(`/itineraries/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  clone(id: string, input: CloneItineraryInput = {}) {
    return apiRequest<Itinerary>(
      `/itineraries/${encodeURIComponent(id)}/clone`,
      {
        method: "POST",
        ...jsonBody(input),
      },
    );
  },

  // Days & reordering
  addDay(itineraryId: string, input: AddDayInput) {
    return apiRequest<Itinerary>(
      `/itineraries/${encodeURIComponent(itineraryId)}/days`,
      {
        method: "POST",
        ...jsonBody(input),
      },
    );
  },

  reorderDays(itineraryId: string, dayIds: string[]) {
    return apiRequest<Itinerary>(
      `/itineraries/${encodeURIComponent(itineraryId)}/days/reorder`,
      {
        method: "PATCH",
        ...jsonBody({ dayIds }),
      },
    );
  },

  updateDay(itineraryId: string, dayId: string, input: UpdateDayInput) {
    return apiRequest<Itinerary>(
      `/itineraries/${encodeURIComponent(itineraryId)}/days/${encodeURIComponent(dayId)}`,
      {
        method: "PATCH",
        ...jsonBody(input),
      },
    );
  },

  deleteDay(itineraryId: string, dayId: string) {
    return apiRequest<Itinerary>(
      `/itineraries/${encodeURIComponent(itineraryId)}/days/${encodeURIComponent(dayId)}`,
      {
        method: "DELETE",
      },
    );
  },

  // Activities & images
  addActivity(itineraryId: string, dayId: string, input: CreateActivityInput) {
    return apiRequest<Itinerary>(
      `/itineraries/${encodeURIComponent(itineraryId)}/days/${encodeURIComponent(dayId)}/activities`,
      {
        method: "POST",
        ...jsonBody(input),
      },
    );
  },

  updateActivity(activityId: string, input: UpdateActivityInput) {
    return apiRequest<Itinerary>(
      `/activities/${encodeURIComponent(activityId)}`,
      {
        method: "PATCH",
        ...jsonBody(input),
      },
    );
  },

  deleteActivity(activityId: string) {
    return apiRequest<Itinerary>(
      `/activities/${encodeURIComponent(activityId)}`,
      {
        method: "DELETE",
      },
    );
  },

  uploadActivityImages(activityId: string, files: File[]) {
    const formData = new FormData();
    for (const file of files.slice(0, 5)) {
      formData.append("images", file);
    }
    return apiRequest<Itinerary>(
      `/activities/${encodeURIComponent(activityId)}/images`,
      {
        method: "POST",
        body: formData,
      },
    );
  },

  deleteActivityImage(activityId: string, imageId: string) {
    return apiRequest<Itinerary>(
      `/activities/${encodeURIComponent(activityId)}/images/${encodeURIComponent(imageId)}`,
      {
        method: "DELETE",
      },
    );
  },

  getActivityMediaUrl(filename: string, owned = false) {
    const base = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api").replace(
      /\/$/,
      "",
    );
    const segment = owned ? "my-media" : "media";
    return `${base}/activities/${segment}/${encodeURIComponent(filename)}`;
  },

  // Day budgets & intercity transport costs
  addDayBudget(itineraryId: string, dayId: string, input: CreateDayBudgetInput) {
    return apiRequest<Itinerary>(
      `/itineraries/${encodeURIComponent(itineraryId)}/days/${encodeURIComponent(dayId)}/budgets`,
      {
        method: "POST",
        ...jsonBody(input),
      },
    );
  },

  updateDayBudget(budgetId: string, input: UpdateDayBudgetInput) {
    return apiRequest<Itinerary>(`/budgets/${encodeURIComponent(budgetId)}`, {
      method: "PATCH",
      ...jsonBody(input),
    });
  },

  deleteDayBudget(budgetId: string) {
    return apiRequest<Itinerary>(`/budgets/${encodeURIComponent(budgetId)}`, {
      method: "DELETE",
    });
  },

  addTransportCost(itineraryId: string, input: CreateTransportCostInput) {
    return apiRequest<Itinerary>(
      `/itineraries/${encodeURIComponent(itineraryId)}/transport-costs`,
      {
        method: "POST",
        ...jsonBody(input),
      },
    );
  },

  updateTransportCost(costId: string, input: UpdateTransportCostInput) {
    return apiRequest<Itinerary>(
      `/transport-costs/${encodeURIComponent(costId)}`,
      {
        method: "PATCH",
        ...jsonBody(input),
      },
    );
  },

  deleteTransportCost(costId: string) {
    return apiRequest<Itinerary>(
      `/transport-costs/${encodeURIComponent(costId)}`,
      {
        method: "DELETE",
      },
    );
  },

  // Budget summary & FX conversion
  getBudgetSummary(
    itineraryId: string,
    currency?: string,
    signal?: AbortSignal,
  ) {
    return apiRequest<BudgetSummaryResponse>(
      `/itineraries/${encodeURIComponent(itineraryId)}/budget-summary${toQueryString({ currency })}`,
      { signal },
    );
  },

  // Hotel & flight search reuse entry points
  getHotelSearch(
    itineraryId: string,
    params: ItineraryHotelsParams = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<ItineraryHotelsResponse>(
      `/itineraries/${encodeURIComponent(itineraryId)}/hotels${toQueryString(params)}`,
      { signal },
    );
  },

  getFlightSearch(
    itineraryId: string,
    params: ItineraryFlightsParams = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<ItineraryFlightsResponse>(
      `/itineraries/${encodeURIComponent(itineraryId)}/flights${toQueryString(params)}`,
      { signal },
    );
  },
};
