import { NextResponse } from 'next/server';

export const DEFAULT_ADMIN_PAGE_SIZE = 25;
export const MAX_ADMIN_PAGE_SIZE = 100;

export function parseAdminPagination(searchParams: URLSearchParams) {
  const requestedPage = Number(searchParams.get('page') || 1);
  const requestedPageSize = Number(searchParams.get('pageSize') || DEFAULT_ADMIN_PAGE_SIZE);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const pageSize =
    Number.isInteger(requestedPageSize) && requestedPageSize > 0
      ? Math.min(requestedPageSize, MAX_ADMIN_PAGE_SIZE)
      : DEFAULT_ADMIN_PAGE_SIZE;
  return { page, pageSize, skip: (page - 1) * pageSize };
}

export function adminError(error: string, status = 400, code = 'ADMIN_REQUEST_FAILED') {
  return NextResponse.json({ error, code }, { status });
}

export function paginationPayload(page: number, pageSize: number, total: number) {
  return {
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export function parseDateFilter(value: string | null, endOfDay = false) {
  if (!value) return null;
  const parsed = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+07:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
