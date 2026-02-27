'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { formatDistanceToNow } from 'date-fns';
import { Bell, CheckCheck, Circle, Loader2, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';

interface Notification {
    id: string;
    title: string;
    body: string;
    notificationType: string;
    referenceType: string | null;
    referenceId: string | null;
    isRead: boolean;
    createdAt: string;
}

function getNotificationHref(n: Notification): string | null {
    if (!n.referenceType || !n.referenceId) return null;
    switch (n.referenceType.toLowerCase()) {
        case 'discussion': return `/discussions/${n.referenceId}`;
        case 'investment': return `/investments/${n.referenceId}`;
        case 'poll': return '/polls';
        case 'transfer': return '/transfers';
        default: return null;
    }
}

function timeAgo(dateStr: string): string {
    try {
        return formatDistanceToNow(new Date(dateStr), { addSuffix: true });
    } catch {
        return '';
    }
}

export default function NotificationsPage() {
    const { data: session } = useSession();
    const router = useRouter();
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [loading, setLoading] = useState(true);

    const loadNotifications = useCallback(async () => {
        try {
            const res = await fetch('/api/notifications?limit=30');
            if (!res.ok) return;
            const data = await res.json();
            if (data.success && Array.isArray(data.data)) {
                setNotifications(data.data);
            }
        } catch {
            // silent
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (session) {
            loadNotifications();
        }
    }, [session, loadNotifications]);

    const markAllRead = async () => {
        try {
            await fetch('/api/notifications/read-all', { method: 'PUT' });
            setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        } catch {
            // silent
        }
    };

    const markOneRead = async (n: Notification) => {
        if (!n.isRead) {
            try {
                await fetch(`/api/notifications/${n.id}/read`, { method: 'PUT' });
                setNotifications((prev) =>
                    prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x))
                );
            } catch {
                // silent
            }
        }
        const href = getNotificationHref(n);
        if (href) {
            router.push(href);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    const unreadCount = notifications.filter(n => !n.isRead).length;

    return (
        <div className="max-w-4xl mx-auto space-y-6">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <Button variant="ghost" size="icon" onClick={() => router.back()}>
                        <ArrowLeft className="h-4 w-4" />
                    </Button>
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight">Notifications</h1>
                        <p className="text-muted-foreground">View your recent updates and activity alerts.</p>
                    </div>
                </div>

                {unreadCount > 0 && (
                    <Button variant="outline" size="sm" onClick={markAllRead} className="gap-2">
                        <CheckCheck className="h-4 w-4" />
                        Mark all read
                    </Button>
                )}
            </div>

            <Card>
                <CardContent className="p-0">
                    <ScrollArea className="h-[600px] w-full rounded-md">
                        {notifications.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-40 text-muted-foreground">
                                <Bell className="h-8 w-8 mb-2 opacity-50" />
                                <p>No notifications found</p>
                            </div>
                        ) : (
                            <div className="divide-y">
                                {notifications.map((n) => (
                                    <button
                                        key={n.id}
                                        onClick={() => markOneRead(n)}
                                        className={`w-full text-left p-4 hover:bg-muted/50 transition-colors flex items-start gap-4 ${!n.isRead ? 'bg-primary/5' : ''}`}
                                    >
                                        <div className="mt-1">
                                            {!n.isRead ? (
                                                <Circle className="h-3 w-3 fill-primary text-primary" />
                                            ) : (
                                                <Circle className="h-3 w-3 text-transparent" />
                                            )}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-baseline justify-between gap-4">
                                                <p className="font-semibold text-foreground">{n.title}</p>
                                                <p className="text-xs text-muted-foreground whitespace-nowrap">{timeAgo(n.createdAt)}</p>
                                            </div>
                                            <p className="mt-1 text-sm text-muted-foreground leading-relaxed">{n.body}</p>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}
                    </ScrollArea>
                </CardContent>
            </Card>
        </div>
    );
}
