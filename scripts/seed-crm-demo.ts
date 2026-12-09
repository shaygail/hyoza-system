import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const tenant = await prisma.tenant.findFirst({ where: { slug: "ourcloud" } });
  if (!tenant) throw new Error("No tenant");

  const existing = await prisma.crmOpportunity.count({ where: { tenantId: tenant.id } });
  if (existing > 0) {
    console.log(`CRM already has ${existing} opportunities — skipping.`);
    return;
  }

  const orgs = await prisma.organisation.findMany({
    where: { tenantId: tenant.id },
    take: 5,
    include: { contacts: { take: 1 } },
  });
  const agent = await prisma.user.findFirst({
    where: { tenantId: tenant.id, email: "admin@ourcloud.local" },
  });
  if (orgs.length === 0) {
    console.log("No organisations — seed core data first.");
    return;
  }

  const samples = [
    { name: "Microsoft 365 Business Premium rollout", stage: "proposal", amount: 4800, probability: 55 },
    { name: "Hosted server + backup", stage: "qualified", amount: 2220, probability: 40 },
    { name: "Firewall refresh project", stage: "negotiation", amount: 12500, probability: 70 },
    { name: "Domain + DNS management", stage: "lead", amount: 240, probability: 20 },
    { name: "Annual support retainer", stage: "won", amount: 9600, probability: 100 },
  ];

  for (let i = 0; i < samples.length; i++) {
    const org = orgs[i % orgs.length];
    const s = samples[i];
    await prisma.crmOpportunity.create({
      data: {
        tenantId: tenant.id,
        organisationId: org.id,
        contactId: org.contacts[0]?.id,
        ownerId: agent?.id,
        name: s.name,
        stage: s.stage,
        amount: s.amount,
        probability: s.probability,
        expectedCloseAt: new Date(Date.now() + (i + 1) * 14 * 24 * 60 * 60 * 1000),
        notes: "Demo CRM opportunity",
      },
    });
  }

  await prisma.crmActivity.create({
    data: {
      tenantId: tenant.id,
      organisationId: orgs[0].id,
      ownerId: agent?.id,
      activityType: "call",
      subject: "Discovery call — M365 licensing",
      dueAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
    },
  });
  await prisma.crmActivity.create({
    data: {
      tenantId: tenant.id,
      organisationId: orgs[1]?.id ?? orgs[0].id,
      ownerId: agent?.id,
      activityType: "meeting",
      subject: "Onsite network review",
      dueAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
    },
  });

  if (orgs[0]) {
    await prisma.crmSite.create({
      data: {
        tenantId: tenant.id,
        organisationId: orgs[0].id,
        name: "Head office",
        address: "12 Quay Street",
        city: "Auckland",
        isPrimary: true,
      },
    });
  }

  console.log("CRM demo seeded: 5 opportunities, 2 activities, 1 site.");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
