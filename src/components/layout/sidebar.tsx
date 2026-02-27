'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Users,
  Wallet,
  CreditCard,
  ArrowLeftRight,
  TrendingUp,
  HandCoins,
  Vote,
  MessageSquare,
  FileText,
  Settings,
  ShieldCheck,
  Menu,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { useState } from 'react';

function normalizeRole(role: string | undefined | null): 'SUPER_ADMIN' | 'ADMIN' | 'FINANCE_ADMIN' | 'MEMBER' {
  const normalized = String(role ?? '')
    .trim()
    .toUpperCase()
    .replace('-', '_');
  if (normalized === 'SUPER_ADMIN') return 'SUPER_ADMIN';
  if (normalized === 'ADMIN') return 'ADMIN';
  if (normalized === 'FINANCE_ADMIN') return 'FINANCE_ADMIN';
  return 'MEMBER';
}

interface SidebarContentProps {
  filteredItems: typeof menuItems;
  pathname: string;
  onNavigate: () => void;
}

const menuItems = [
  {
    title: 'Dashboard',
    href: '/',
    icon: LayoutDashboard,
    roles: ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'MEMBER'],
  },
  {
    title: 'Members',
    href: '/members',
    icon: Users,
    roles: ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'MEMBER'],
  },
  {
    title: 'Holders',
    href: '/holders',
    icon: Wallet,
    roles: ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'MEMBER'],
  },
  {
    title: 'Add Money',
    href: '/add-money',
    icon: CreditCard,
    roles: ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN'],
  },
  {
    title: 'Expenses',
    href: '/expenses',
    icon: CreditCard,
    roles: ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'MEMBER'],
  },
  {
    title: 'Transfers',
    href: '/transfers',
    icon: ArrowLeftRight,
    roles: ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'MEMBER'],
  },
  {
    title: 'Investments',
    href: '/investments',
    icon: TrendingUp,
    roles: ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'MEMBER'],
  },
  {
    title: 'Loans',
    href: '/loans',
    icon: HandCoins,
    roles: ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'MEMBER'],
  },
  {
    title: 'Polls',
    href: '/polls',
    icon: Vote,
    roles: ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'MEMBER'],
  },
  {
    title: 'Discussions',
    href: '/discussions',
    icon: MessageSquare,
    roles: ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'MEMBER'],
  },
  {
    title: 'Reports',
    href: '/reports',
    icon: FileText,
    roles: ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN', 'MEMBER'],
  },
  {
    title: 'Admin Panel',
    href: '/admin',
    icon: Settings,
    roles: ['SUPER_ADMIN'],
  },
  {
    title: 'Audit Logs',
    href: '/admin/audit-logs',
    icon: ShieldCheck,
    roles: ['SUPER_ADMIN', 'FINANCE_ADMIN'],
  },
];

function SidebarContent({ filteredItems, pathname, onNavigate }: SidebarContentProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center border-b px-4">
        <Link href="/" className="flex items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/synerzy-logo.webp"
            alt="Synerzy"
            style={{ height: '44px', width: 'auto', display: 'block' }}
          />
        </Link>
      </div>
      <nav className="flex-1 space-y-1 p-4">
        {filteredItems.map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <item.icon className="h-5 w-5" />
              {item.title}
            </Link>
          );
        })}
      </nav>
      <div className="border-t p-4">
        <div className="rounded-lg bg-muted p-4">
          <p className="text-xs text-muted-foreground">
            Synerzy Finance Portal
          </p>
          <p className="text-xs text-muted-foreground">Developed by Tofsir</p>
        </div>
      </div>
    </div>
  );
}

interface SidebarProps {
  role: string;
}

export function Sidebar({ role }: SidebarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const normalizedRole = normalizeRole(role);

  const filteredItems = menuItems.filter((item) => item.roles.includes(normalizedRole));

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:bg-card">
        <SidebarContent
          filteredItems={filteredItems}
          pathname={pathname}
          onNavigate={() => { }}
        />
      </aside>

      {/* Mobile Sidebar */}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
          >
            <Menu className="h-6 w-6" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-64 p-0">
          <SidebarContent
            filteredItems={filteredItems}
            pathname={pathname}
            onNavigate={() => setOpen(false)}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
