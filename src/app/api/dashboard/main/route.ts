import { NextRequest, NextResponse } from 'next/server';
import { GET as getDashboard } from '@/app/api/dashboard/route';

export async function GET(request: NextRequest) {
  return getDashboard(request);
}
