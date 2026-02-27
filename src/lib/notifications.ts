/**
 * Notification helpers
 *
 * All functions are fire-and-forget safe — callers wrap in try/catch so that
 * notification failures never break the primary operation.
 */

interface NotificationPayload {
    title: string;
    body: string;
    notificationType: string;
    referenceType?: string;
    referenceId?: string;
}

/**
 * Create notifications for a list of user IDs.
 * Uses createMany for efficiency — silently skips duplicates if any arise.
 */
export async function notifyUsers(
    db: any,
    recipientIds: string[],
    payload: NotificationPayload
): Promise<void> {
    if (!recipientIds || recipientIds.length === 0) return;

    await db.notification.createMany({
        data: recipientIds.map((recipientId) => ({
            recipientId,
            title: payload.title,
            body: payload.body,
            notificationType: payload.notificationType,
            referenceType: payload.referenceType ?? null,
            referenceId: payload.referenceId ?? null,
        })),
        skipDuplicates: true,
    });
}

/**
 * Returns the IDs of all ACTIVE regular members (User model).
 * Super admins live in a separate model and cannot receive notifications
 * due to the FK constraint on notifications.recipientId → users.id.
 */
export async function getAllActiveMemberIds(db: any): Promise<string[]> {
    const users = await db.user.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true },
    });
    return users.map((u: { id: string }) => u.id);
}

/**
 * Returns IDs of ACTIVE users who have an admin-level role.
 * Used for transfer notifications (admins only).
 */
export async function getAdminUserIds(db: any): Promise<string[]> {
    const users = await db.user.findMany({
        where: {
            status: 'ACTIVE',
            role: { in: ['ADMIN', 'FINANCE_ADMIN'] },
        },
        select: { id: true },
    });
    return users.map((u: { id: string }) => u.id);
}
