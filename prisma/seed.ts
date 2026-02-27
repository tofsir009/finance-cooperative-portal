import { PrismaClient, Role, MemberStatus, HolderType, Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting seed...');

  // Create Super Admin
  const superAdminPasswordHash = await bcrypt.hash('admin123', 12);
  const superAdmin = await prisma.superAdmin.create({
    data: {
      systemId: 'SYNERZY-SA',
      name: 'Super Admin',
      passwordHash: superAdminPasswordHash,
    },
  });
  console.log('✅ Created Super Admin:', superAdmin.systemId);

  // Create Holders
  const holders = await Promise.all([
    prisma.holder.create({
      data: {
        holderCode: 'ACC1',
        holderName: 'Bank Account 1',
        holderType: HolderType.BANK_ACCOUNT,
        sortOrder: 1,
      },
    }),
    prisma.holder.create({
      data: {
        holderCode: 'ACC2',
        holderName: 'Bank Account 2',
        holderType: HolderType.BANK_ACCOUNT,
        sortOrder: 2,
      },
    }),
    prisma.holder.create({
      data: {
        holderCode: 'OWN1',
        holderName: 'Ahmed Ali',
        holderType: HolderType.PERSON,
        sortOrder: 3,
      },
    }),
    prisma.holder.create({
      data: {
        holderCode: 'OWN2',
        holderName: 'Hassan Rahman',
        holderType: HolderType.PERSON,
        sortOrder: 4,
      },
    }),
    prisma.holder.create({
      data: {
        holderCode: 'OWN3',
        holderName: 'Nasrin Begum',
        holderType: HolderType.PERSON,
        sortOrder: 5,
      },
    }),
  ]);
  console.log('✅ Created 5 holders');

  // Create System Settings
  await prisma.systemSetting.createMany({
    data: [
      {
        settingKey: 'fine_system_enabled',
        settingValue: 'false',
        settingType: 'boolean',
        description: 'Enable fine calculation',
      },
      {
        settingKey: 'first_month_amount_per_share',
        settingValue: '3000',
        settingType: 'integer',
        description: 'Feb 2025 contribution per share',
      },
      {
        settingKey: 'regular_month_amount_per_share',
        settingValue: '2000',
        settingType: 'integer',
        description: 'Monthly contribution per share from March 2025',
      },
      {
        settingKey: 'founding_month',
        settingValue: '2025-02-01',
        settingType: 'string',
        description: 'First contribution month',
      },
      {
        settingKey: 'system_announcement',
        settingValue: null,
        settingType: 'string',
        description: 'Global banner message for all members',
      },
    ],
  });
  console.log('✅ Created system settings');

  // Create Fine System Setting
  await prisma.fineSystemSetting.create({
    data: {
      isEnabled: false,
    },
  });
  console.log('✅ Created fine system setting');

  // Create Contribution Cycles (Feb 2025 to current month + 12)
  const foundingDate = new Date('2025-02-01');
  const today = new Date();
  const endDate = new Date(today.getFullYear() + 1, today.getMonth() + 12, 1);
  
  let currentDate = new Date(foundingDate);
  const cycles: Prisma.ContributionCycleCreateManyInput[] = [];
  
  while (currentDate <= endDate) {
    const dueDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), 15);
    const isFirstMonth = currentDate.getMonth() === 1 && currentDate.getFullYear() === 2025;
    const amountPerShare = isFirstMonth ? 3000 : 2000;
    
    cycles.push({
      cycleName: `${currentDate.toLocaleString('en-US', { month: 'long' })} ${currentDate.getFullYear()}`,
      cycleMonth: new Date(currentDate),
      dueDate: dueDate,
      amountPerShare: amountPerShare,
    });
    
    currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1);
  }
  
  await prisma.contributionCycle.createMany({ data: cycles });
  console.log(`✅ Created ${cycles.length} contribution cycles`);

  // Create sample members
  const memberPasswordHash = await bcrypt.hash('password123', 12);
  const sampleMembers = [
    {
      memberId: 'SYN-001',
      nameBangla: 'রহিম উদ্দিন',
      nameEnglish: 'Rahim Uddin',
      email: 'rahim@example.com',
      mobile: '+8801700000001',
      role: Role.ADMIN,
      status: MemberStatus.ACTIVE,
      sharesCount: 1,
    },
    {
      memberId: 'SYN-002',
      nameBangla: 'করিম হোসেন',
      nameEnglish: 'Karim Hossain',
      email: 'karim@example.com',
      mobile: '+8801700000002',
      role: Role.FINANCE_ADMIN,
      status: MemberStatus.ACTIVE,
      sharesCount: 1,
    },
    {
      memberId: 'SYN-003',
      nameBangla: 'ফারিদা আক্তার',
      nameEnglish: 'Farida Akter',
      email: 'farida@example.com',
      mobile: '+8801700000003',
      role: Role.MEMBER,
      status: MemberStatus.ACTIVE,
      sharesCount: 2,
    },
    {
      memberId: 'SYN-004',
      nameBangla: 'আব্দুল করিম',
      nameEnglish: 'Abdul Karim',
      email: 'abdul@example.com',
      mobile: '+8801700000004',
      role: Role.MEMBER,
      status: MemberStatus.ACTIVE,
      sharesCount: 1,
    },
    {
      memberId: 'SYN-005',
      nameBangla: 'সালমা বেগম',
      nameEnglish: 'Salma Begum',
      email: 'salma@example.com',
      mobile: '+8801700000005',
      role: Role.MEMBER,
      status: MemberStatus.ACTIVE,
      sharesCount: 1,
    },
    {
      memberId: 'SYN-006',
      nameBangla: 'জামাল হোসেন',
      nameEnglish: 'Jamal Hossain',
      email: 'jamal@example.com',
      mobile: '+8801700000006',
      role: Role.MEMBER,
      status: MemberStatus.LATE,
      sharesCount: 1,
    },
    {
      memberId: 'SYN-007',
      nameBangla: 'নাজমুল ইসলাম',
      nameEnglish: 'Nazmul Islam',
      email: 'nazmul@example.com',
      mobile: '+8801700000007',
      role: Role.MEMBER,
      status: MemberStatus.ACTIVE,
      sharesCount: 1,
    },
    {
      memberId: 'SYN-008',
      nameBangla: 'রুমানা আক্তার',
      nameEnglish: 'Rumana Akter',
      email: 'rumana@example.com',
      mobile: '+8801700000008',
      role: Role.MEMBER,
      status: MemberStatus.ACTIVE,
      sharesCount: 2,
    },
  ];

  for (const member of sampleMembers) {
    await prisma.user.create({
      data: {
        ...member,
        passwordHash: memberPasswordHash,
        membershipStart: foundingDate,
        votingEligible: true,
      },
    });
  }
  console.log(`✅ Created ${sampleMembers.length} sample members`);

  // Create role history for admin and finance admin
  const adminUser = await prisma.user.findUnique({ where: { memberId: 'SYN-001' } });
  const financeAdminUser = await prisma.user.findUnique({ where: { memberId: 'SYN-002' } });

  if (adminUser) {
    await prisma.roleHistory.create({
      data: {
        memberId: adminUser.id,
        role: 'admin',
        assignedBy: 'Super Admin',
      },
    });
  }

  if (financeAdminUser) {
    await prisma.roleHistory.create({
      data: {
        memberId: financeAdminUser.id,
        role: 'finance_admin',
        assignedBy: 'Super Admin',
      },
    });
  }
  console.log('✅ Created role history');

  console.log('🎉 Seed completed successfully!');
  console.log('\n📋 Login Credentials:');
  console.log('  Super Admin: SYNERZY-SA / admin123');
  console.log('  Admin: rahim@example.com / password123');
  console.log('  Finance Admin: karim@example.com / password123');
  console.log('  Member: farida@example.com / password123');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
