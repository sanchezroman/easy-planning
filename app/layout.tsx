import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Easy Planning | DepEd ILAW lesson plans',
  description:
    'Draft a DepEd ILAW + 7E lesson plan, review it section by section, and export the plan, the deck and the Emergency Learning Kit.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-PH">
      <body>{children}</body>
    </html>
  );
}
