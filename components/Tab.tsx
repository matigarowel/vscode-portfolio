'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';

import styles from '@/styles/Tab.module.css';

interface TabProps {
  icon: string;
  filename: string;
  path: string;
  query?: string;
}

const Tab = ({ icon, filename, path, query }: TabProps) => {
  const pathname = usePathname();
  const isActive = pathname === path;

  return (
    <Link
      href={query ? `${path}?${query}` : path}
      onClick={() => {
        window.dispatchEvent(
          new CustomEvent('browser-view-change', {
            detail: { view: query?.replace('view=', '') || 'mcp' },
          }),
        );
      }}
    >
      <div
        className={`${styles.tab} ${isActive && styles.active}`}
      >
        <Image src={icon} alt={filename} height={18} width={18} />
        <p>{filename}</p>
      </div>
    </Link>
  );
};

export default Tab;
