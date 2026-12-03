'use client';
import Link from 'next/link';
import AuthButton from '@/components/AuthButton';
import LanguageChips from '@/components/i18n/LanguageChips';
import { useI18n } from '@/components/i18n/LanguageProvider';

export default function SiteHeader() {
  const { t, bi } = useI18n();
  return (
    <header className="site-head">
      <Link href="/" className={`brand${bi ? ' brand-bi' : ''}`}>🐾 {t('brand.name')}</Link>
      <LanguageChips />
      <AuthButton />
    </header>
  );
}
