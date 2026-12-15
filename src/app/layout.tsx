import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://cohort-scope.vercel.app'),
  title: 'CohortScope: Solana Market-Mechanics & Launch Cohort Autopsy Terminal',
  description:
    'Dissect who is winning vs. who is providing exit liquidity on Solana token launches using CoinGecko Analyst data and live Solana RPC.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="min-h-screen bg-[#080A0F] text-[#EAECEF] antialiased">
        {children}
      </body>
    </html>
  );
}
