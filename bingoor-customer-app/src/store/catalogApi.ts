import { createApi, fakeBaseQuery } from '@reduxjs/toolkit/query/react';
import {
  fetchCategory,
  fetchCategoryTree,
  fetchHome,
  fetchProduct,
  fetchProducts,
} from '../api/catalog';
import { fetchFestival, fetchNotices, fetchPublicSettings } from '../api/support';
import { getErrorMessage } from '../api/client';
import type {
  Category,
  CategoryPage,
  FestivalPage,
  HomeData,
  Notice,
  Paged,
  ProductDetail,
  ProductQuery,
  ProductSummary,
  PublicSettings,
} from '../types';

/**
 * Catalogue data via RTK Query. Responses are cached for a few minutes and
 * shared, concurrent identical requests are deduped, pull-to-refresh refetches.
 * Still goes through the axios client, so auth and token refresh are unchanged.
 */
async function run<T>(
  load: () => Promise<T>,
): Promise<{ data: T } | { error: string }> {
  try {
    return { data: await load() };
  } catch (e) {
    return { error: getErrorMessage(e) };
  }
}

export const catalogApi = createApi({
  reducerPath: 'catalog',
  baseQuery: fakeBaseQuery<string>(),
  keepUnusedDataFor: 300,
  endpoints: build => ({
    // arg = delivery-point key; the client adds the pin, this just splits the cache per area
    home: build.query<HomeData, string>({ queryFn: () => run(fetchHome) }),
    // same as home: per-area cache, far customers get fewer categories
    categoryTree: build.query<Category[], string>({
      queryFn: () => run(fetchCategoryTree),
    }),
    category: build.query<CategoryPage, { slug: string; at?: string }>({
      queryFn: ({ slug }) => run(() => fetchCategory(slug)),
    }),
    products: build.query<Paged<ProductSummary>, ProductQuery & { at?: string }>({
      queryFn: ({ at: _area, ...q }) => run(() => fetchProducts(q)),
    }),
    product: build.query<ProductDetail, { id: string; at?: string; point?: { lat: number; lng: number } | null }>({
      queryFn: ({ id, point }) => run(() => fetchProduct(id, point)),
      // Stock and price move; a product page should not be minutes old.
      keepUnusedDataFor: 60,
    }),
    // festival switch decides whether the tab exists; read once and shared
    publicSettings: build.query<PublicSettings, void>({
      queryFn: () => run(fetchPublicSettings),
    }),
    festival: build.query<FestivalPage, string>({
      queryFn: () => run(fetchFestival),
    }),
    notices: build.query<Notice[], void>({
      queryFn: () => run(fetchNotices),
      keepUnusedDataFor: 60,
    }),
  }),
});

export const {
  useHomeQuery,
  useCategoryTreeQuery,
  useCategoryQuery,
  useProductsQuery,
  useProductQuery,
  usePublicSettingsQuery,
  useFestivalQuery,
  useNoticesQuery,
} = catalogApi;
