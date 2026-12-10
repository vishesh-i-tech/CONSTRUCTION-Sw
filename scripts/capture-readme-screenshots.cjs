const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUTPUT_DIR = path.resolve(__dirname, '../docs/screenshots');
if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

const APP_URL = 'http://localhost:5173';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function seedAndAuthenticate(page) {
  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await sleep(600);

  await page.evaluate(async () => {
    const { db } = await import('/src/core/db/database.ts');
    const { hashCredential } = await import('/src/utils/cryptoUtils.ts');

    const contractorId = 'contractor-readme-owner';
    await db.seedDemoData(contractorId);

    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    // Populate realistic daily labour muster rolls for today
    await db.labourRecords.bulkPut([
      {
        id: 'lab-rec-1',
        siteId: 'site-1',
        date: today,
        totalWorkers: 5,
        totalDailyWage: 3750,
        totalPaid: 2500,
        notes: 'First floor column shuttering & concrete casting crew',
        entries: [
          {
            id: 'lab-ent-1',
            recordId: 'lab-rec-1',
            workerName: 'Mohan Lal',
            role: 'Mason',
            attendanceStatus: 'full_day',
            dailyWage: 950,
            paidAmount: 950,
            balanceDue: 0,
            paymentStatus: 'paid',
          },
          {
            id: 'lab-ent-2',
            recordId: 'lab-rec-1',
            workerName: 'Raju Kumar',
            role: 'Helper',
            attendanceStatus: 'full_day',
            dailyWage: 600,
            paidAmount: 400,
            balanceDue: 200,
            paymentStatus: 'unpaid',
          },
          {
            id: 'lab-ent-3',
            recordId: 'lab-rec-1',
            workerName: 'Vikram Singh',
            role: 'Mason',
            attendanceStatus: 'overtime',
            dailyWage: 900,
            paidAmount: 650,
            balanceDue: 700,
            paymentStatus: 'unpaid',
          },
          {
            id: 'lab-ent-4',
            recordId: 'lab-rec-1',
            workerName: 'Deepak Verma',
            role: 'Electrician',
            attendanceStatus: 'half_day',
            dailyWage: 800,
            paidAmount: 500,
            balanceDue: -100,
            paymentStatus: 'advance',
          },
          {
            id: 'lab-ent-5',
            recordId: 'lab-rec-1',
            workerName: 'Kamlesh Yadav',
            role: 'Helper',
            attendanceStatus: 'full_day',
            dailyWage: 500,
            paidAmount: 0,
            balanceDue: 500,
            paymentStatus: 'unpaid',
          },
        ],
      },
      {
        id: 'lab-rec-2',
        siteId: 'site-2',
        date: today,
        totalWorkers: 4,
        totalDailyWage: 2900,
        totalPaid: 2900,
        notes: 'Basement retaining wall curing & waterproofing',
        entries: [
          {
            id: 'lab-ent-6',
            recordId: 'lab-rec-2',
            workerName: 'Suresh Mistri',
            role: 'Mason',
            attendanceStatus: 'full_day',
            dailyWage: 950,
            paidAmount: 950,
            balanceDue: 0,
            paymentStatus: 'paid',
          },
          {
            id: 'lab-ent-7',
            recordId: 'lab-rec-2',
            workerName: 'Mahesh Pal',
            role: 'Plumber',
            attendanceStatus: 'full_day',
            dailyWage: 850,
            paidAmount: 850,
            balanceDue: 0,
            paymentStatus: 'paid',
          },
          {
            id: 'lab-ent-8',
            recordId: 'lab-rec-2',
            workerName: 'Anil Kumar',
            role: 'Helper',
            attendanceStatus: 'full_day',
            dailyWage: 550,
            paidAmount: 550,
            balanceDue: 0,
            paymentStatus: 'paid',
          },
          {
            id: 'lab-ent-9',
            recordId: 'lab-rec-2',
            workerName: 'Sonu Kumar',
            role: 'Helper',
            attendanceStatus: 'full_day',
            dailyWage: 550,
            paidAmount: 550,
            balanceDue: 0,
            paymentStatus: 'paid',
          },
        ],
      },
    ]);

    const hashed = await hashCredential('1234');
    await db.account.put({
      id: contractorId,
      name: 'Rajesh Sharma',
      phone: '9876543210',
      companyName: 'Sharma Civil & Infra Works',
      trade: 'construction',
      role: 'owner',
      password: hashed,
      pinLock: hashed,
      isPinLockEnabled: false,
      isAntiDeleteEnabled: false,
      language: 'en',
      themeMode: 'light',
      tutorialCompleted: true,
      createdAt: new Date().toISOString(),
    });
    localStorage.setItem('sitesaathi_active_user_id', contractorId);
    sessionStorage.setItem('sitesaathi_unlocked', 'true');
  });

  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await sleep(1400);
}

async function seedSupervisorMobile(page) {
  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await sleep(600);

  await page.evaluate(async () => {
    const { db } = await import('/src/core/db/database.ts');
    const { hashCredential } = await import('/src/utils/cryptoUtils.ts');

    const supId = 'supervisor-readme-demo';
    await db.clearAllData();
    const hashed = await hashCredential('1234');
    await db.account.put({
      id: supId,
      name: 'Ramesh Verma',
      phone: '9811111111',
      companyName: 'Sharma Civil & Infra Works',
      trade: 'construction',
      role: 'supervisor',
      assignedSiteIds: ['sup-site-1', 'sup-site-2'],
      password: hashed,
      pinLock: hashed,
      isPinLockEnabled: false,
      isAntiDeleteEnabled: false,
      language: 'en',
      themeMode: 'light',
      tutorialCompleted: true,
      createdAt: new Date().toISOString(),
    });

    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    await db.sites.bulkPut([
      {
        id: 'sup-site-1',
        contractorId: supId,
        name: 'Sharma Villa (G+2 Residential)',
        location: 'Sector 14, Mansarovar, Jaipur',
        siteType: 'Residential',
        estimatedBudget: 1450000,
        workStatus: 'ongoing',
        paymentStatus: 'partially_paid',
        startDate: '2026-08-01',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'sup-site-2',
        contractorId: supId,
        name: 'Royal Greens Commercial Plaza',
        location: 'Ring Road, Civil Lines',
        siteType: 'Commercial',
        estimatedBudget: 3200000,
        workStatus: 'ongoing',
        paymentStatus: 'unpaid',
        startDate: '2026-09-10',
        createdAt: new Date().toISOString(),
      },
    ]);

    await db.issueTypes.bulkPut([
      {
        id: 'iss-1',
        organizationId: 'org-demo',
        labelEn: 'Cement Shortage',
        labelHi: 'सीमेंट की कमी',
        icon: '📦',
        sortOrder: 1,
        isActive: true,
        isDefault: true,
      },
      {
        id: 'iss-2',
        organizationId: 'org-demo',
        labelEn: 'Labour Shortfall',
        labelHi: 'लेबर की कमी',
        icon: '👷',
        sortOrder: 2,
        isActive: true,
        isDefault: true,
      },
      {
        id: 'iss-3',
        organizationId: 'org-demo',
        labelEn: 'Rain / Weather Delay',
        labelHi: 'बारिश / मौसम देरी',
        icon: '🌧️',
        sortOrder: 3,
        isActive: true,
        isDefault: true,
      },
    ]);

    await db.dailyRecords.put({
      id: 'dpr-demo-1',
      clientId: 'dpr-demo-1',
      siteId: 'sup-site-1',
      siteName: 'Sharma Villa (G+2 Residential)',
      recordDate: today,
      status: 'full',
      capturedAt: new Date().toISOString(),
      missingPhoto: false,
      missingVoice: false,
      submittedBy: supId,
      submitterName: 'Ramesh Verma',
      synced: true,
    });

    localStorage.setItem('sitesaathi_active_user_id', supId);
    sessionStorage.setItem('sitesaathi_unlocked', 'true');
  });

  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await sleep(1400);
}

async function closeTopModal(page) {
  const closeBtn = page.locator('div.fixed button:has(svg.lucide-x)').first();
  if (await closeBtn.isVisible()) {
    await closeBtn.click();
    await sleep(450);
  }
}

async function run() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const onlyTarget = onlyArg ? onlyArg.replace('--only=', '') : null;

  console.log('Capturing SiteSaathi screenshots from running app...');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });

  try {
    // 1. Auth Screen (Sign In view with Owner vs Supervisor PIN toggle)
    if (!onlyTarget || onlyTarget === '01') {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 840 },
        deviceScaleFactor: 2,
      });
      const page = await context.newPage();
      await page.goto(APP_URL, { waitUntil: 'networkidle' });
      await sleep(900);
      const englishBtn = page.locator('button:has-text("English")').first();
      if (await englishBtn.isVisible()) {
        await englishBtn.click();
        await sleep(300);
      }
      const signInEntry = page.locator('text=I Already Have An Account').first();
      if (await signInEntry.isVisible()) {
        await signInEntry.click();
        await sleep(500);
      }
      await page.screenshot({ path: path.join(OUTPUT_DIR, '01-auth-signin.png') });
      console.log('✓ Captured 01-auth-signin.png');
      await context.close();
    }

    // 2-7. Desktop Authenticated Screens (1280x840)
    if (!onlyTarget || ['02', '03', '04', '05', '06', '07'].includes(onlyTarget)) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();

    await page.route('**/api/v1/supervisors', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            supervisors: [
              {
                id: 'sup-demo-1',
                name: 'Ramesh Verma',
                phone: '919811111111',
                role: 'supervisor',
                isActive: true,
                language: 'hi',
                assignedSites: [
                  { id: 'site-1', name: 'Sharma Villa (G+2 Residential)' },
                  { id: 'site-2', name: 'Royal Greens Commercial Plaza' },
                ],
                assignedSiteIds: ['site-1', 'site-2'],
                createdAt: new Date().toISOString(),
              },
              {
                id: 'sup-demo-2',
                name: 'Suresh Yadav',
                phone: '919822222222',
                role: 'supervisor',
                isActive: true,
                language: 'hi',
                assignedSites: [{ id: 'site-3', name: 'Govt. Canal Bridge Repair' }],
                assignedSiteIds: ['site-3'],
                createdAt: new Date().toISOString(),
              },
            ],
          }),
        });
      } else {
        await route.continue();
      }
    });

    await seedAndAuthenticate(page);

    // 2. Owner Dashboard
    await page.screenshot({ path: path.join(OUTPUT_DIR, '02-owner-dashboard.png') });
    console.log('✓ Captured 02-owner-dashboard.png');

    // 3. Sites List Tab
    await page.locator('button[title="Sites"]').click();
    await sleep(700);
    await page.screenshot({ path: path.join(OUTPUT_DIR, '03-sites-management.png') });
    console.log('✓ Captured 03-sites-management.png');

    // 4. Site Details Drilldown Modal
    const firstSiteCard = page.locator('main h3').first();
    if (await firstSiteCard.isVisible()) {
      await firstSiteCard.click();
      await sleep(700);
      await page.screenshot({ path: path.join(OUTPUT_DIR, '04-site-details.png') });
      console.log('✓ Captured 04-site-details.png');
      await closeTopModal(page);
    }

    // 5. Labour Muster Roll Tab (with seeded daily workers)
    await page.locator('button[title="Workers"]').click();
    await sleep(700);
    await page.screenshot({ path: path.join(OUTPUT_DIR, '05-labour-muster.png') });
    console.log('✓ Captured 05-labour-muster.png');

    // 6. Team & Supervisor Permissions Modal
    const teamBtn = page.locator('header button[title*="Team"]').first();
    if (await teamBtn.isVisible()) {
      await teamBtn.click();
      await sleep(800);
      await page.screenshot({ path: path.join(OUTPUT_DIR, '06-team-permissions.png') });
      console.log('✓ Captured 06-team-permissions.png');
      await closeTopModal(page);
    }

    // 7. WhatsApp Daily Digest Modal (from Dashboard)
    await page.locator('button[title="Home"]').click();
    await sleep(600);
    const shareBtn = page.locator('button:has-text("Share")').first();
    if (await shareBtn.isVisible()) {
      await shareBtn.click();
      await sleep(900);
      await page.screenshot({ path: path.join(OUTPUT_DIR, '07-whatsapp-digest.png') });
      console.log('✓ Captured 07-whatsapp-digest.png');
    }

    await context.close();
    }

    // 8. Mobile Owner Dashboard (430x880)
    if (!onlyTarget || onlyTarget === '08') {
      const mobileContext = await browser.newContext({
        viewport: { width: 430, height: 880 },
        deviceScaleFactor: 2,
      });
      const mobilePage = await mobileContext.newPage();
      await seedAndAuthenticate(mobilePage);
      await mobilePage.screenshot({ path: path.join(OUTPUT_DIR, '08-mobile-dashboard.png') });
      console.log('✓ Captured 08-mobile-dashboard.png');
      await mobileContext.close();
    }
  } finally {
    await browser.close();
  }

  console.log(`\nAll screenshots saved to ${OUTPUT_DIR}`);
}

run().catch((err) => {
  console.error('Screenshot capture failed:', err);
  process.exit(1);
});
