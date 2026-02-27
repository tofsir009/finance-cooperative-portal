import { NextRequest } from 'next/server';
import { POST as postContributions } from '@/app/api/payments/contributions/route';

export async function POST(request: NextRequest) {
  return postContributions(request);
}
