import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const [holders, contributions, expenses, emrgTxs] = await Promise.all([
            prisma.holder.findMany({
                include: { holderTransactions: true },
            }),
            prisma.contribution.aggregate({
                _sum: { amountPaid: true },
            }),
            prisma.organizationalExpense.aggregate({
                where: { deletedAt: null },
                _sum: { amount: true },
            }),
            prisma.emergencyFundTransaction.findMany(),
        ]);

        const totalFund = holders.reduce((sum, holder) => {
            const balance = holder.holderTransactions.reduce((acc, tx) => {
                return acc + (tx.direction === 'IN' ? tx.amount : -tx.amount);
            }, 0);
            return sum + balance;
        }, 0);

        const emergencyFund = emrgTxs.reduce((sum, tx) => {
            return sum + (tx.transactionType === 'CREDIT' ? tx.amount : -tx.amount);
        }, 0);

        return NextResponse.json({
            success: true,
            data: {
                totalFund,
                totalCollected: contributions._sum.amountPaid ?? 0,
                totalExpenses: expenses._sum.amount ?? 0,
                emergencyFund,
            },
        });
    } catch (error) {
        console.error('Summary cards error:', error);
        return NextResponse.json(
            { success: false, error: 'Failed to fetch summary stats' },
            { status: 500 }
        );
    }
}
