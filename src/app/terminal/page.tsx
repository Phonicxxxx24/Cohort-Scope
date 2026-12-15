import React from 'react';
import { TerminalClient } from '@/components/TerminalClient';

interface TerminalPageProps {
  searchParams: Promise<{
    autopsy?: string;
    pool?: string;
  }>;
}

export default async function TerminalPage({ searchParams }: TerminalPageProps) {
  const params = await searchParams;
  return (
    <TerminalClient
      initialAutopsyMode={params.autopsy ?? null}
      initialPool={params.pool ?? null}
    />
  );
}
