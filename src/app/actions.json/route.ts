import { NextResponse } from 'next/server';
import { SOLANA_ACTIONS_HEADERS } from '@/lib/solana/actions';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      rules: [
        {
          pathPattern: '/terminal',
          apiPath: '/api/actions/autopsy',
        },
        {
          pathPattern: '/api/actions/autopsy',
          apiPath: '/api/actions/autopsy',
        },
        {
          pathPattern: '/api/actions/autopsy/**',
          apiPath: '/api/actions/autopsy/**',
        },
      ],
    },
    {
      status: 200,
      headers: SOLANA_ACTIONS_HEADERS,
    },
  );
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: SOLANA_ACTIONS_HEADERS,
  });
}
