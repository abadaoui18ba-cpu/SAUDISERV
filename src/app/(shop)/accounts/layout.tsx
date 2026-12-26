import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { runsBooks } from '@/domain/modules/books/access';
import { requireModule } from '@/server/viewer';

/** The shop's accounts (docs/modules-architecture.md): the owner's alone, where the section works in the shop. Each page checks again. */
export default async function AccountsLayout({ children }: { children: ReactNode }) {
  const viewer = await requireModule('books');
  if (!runsBooks(viewer.role)) notFound();
  const { errors, forms, books } = await getMessages();
  return (
    <NextIntlClientProvider messages={{ errors, forms, books: { pieces: books.pieces, kinds: books.kinds, boxes: books.boxes, expense: books.expense, move: books.move, price: books.price, vat: books.vat } }}>
      {children}
    </NextIntlClientProvider>
  );
}
