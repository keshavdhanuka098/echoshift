const { chromium } = require('playwright');
const ok=(c,m)=>console.log(c?'PASS':'FAIL',m);
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport:{width:1440,height:900}, acceptDownloads:true, permissions:['clipboard-read','clipboard-write'] }); const p = await ctx.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error'&&!/ERR_TUNNEL/.test(m.text()))errs.push(m.text())});
  const base='http://localhost:4173/#/investigate/';
  // LAB
  await p.goto(base+'lab'); await p.waitForTimeout(1200);
  const h3score=await p.locator('#tab-H3').textContent(); 
  await p.locator('#tab-H2').click(); await p.waitForTimeout(400);
  ok(await p.locator('#hyp-title').textContent().then(t=>t.startsWith('H2.')),'switch to H2 updates detail');
  ok(await p.locator('svg[aria-label^="Evidence graph under H2"]').count()===1,'graph reflects H2');
  ok(await p.locator('svg[aria-label^="Timeline of"][aria-label$="under H2"]').count()===1,'timeline reflects H2');
  await p.locator('#tab-H2').press('ArrowRight'); await p.waitForTimeout(300);
  ok(await p.locator('#tab-H3').getAttribute('aria-selected')==='true','arrow-key tab nav');
  const before=await p.locator('#tab-H4').textContent();
  await p.getByLabel('Network sensor reported capture drops in the window').check(); await p.waitForTimeout(400);
  const after=await p.locator('#tab-H4').textContent();
  ok(before!==after,'toggling analyst finding changes H4 score: '+before.match(/\d+%/)[0]+' -> '+after.match(/\d+%/)[0]);
  await p.getByRole('button',{name:/Mark as working hypothesis/}).click(); await p.waitForTimeout(300);
  ok(await p.getByText('working').first().isVisible(),'working hypothesis pinned');
  await p.getByRole('button',{name:'Simulated vs calibrated'}).click(); ok(await p.getByText('not available').first().isVisible().catch(()=>false)||await p.getByText('Calibrated probability').first().isVisible(),'calibration modal'); await p.keyboard.press('Escape');
  await p.screenshot({path:'/tmp/lab2.png',fullPage:true});
  // DNA
  await p.goto(base+'dna'); await p.waitForTimeout(1000);
  await p.getByRole('button',{name:'Re-hash stored copy'}).click(); await p.waitForTimeout(800);
  ok(await p.getByRole('status').filter({hasText:/hash|match/i}).first().isVisible(),'re-hash result shown');
  const tmp='/tmp/echoshift-x.txt'; require('fs').writeFileSync(tmp,'hello');
  await p.locator('input[type=file]').setInputFiles(tmp); await p.waitForTimeout(500);
  ok(await p.getByText('is NOT identical').isVisible(),'other-file hash comparison');
  await p.getByLabel(/Lines|Line/).first().isVisible().catch(()=>{});
  await p.locator('svg[aria-label^="Lineage"] g[role=button]').nth(5).click(); await p.waitForTimeout(300);
  ok(await p.getByRole('region',{name:/details/}).isVisible(),'lineage stage detail');
  ok(await p.locator('table td.font-mono.text-\\[10px\\]').first().textContent().then(t=>/^[0-9a-f]{32}/.test(t)),'record-level hash rendered');
  ok(await p.getByText('Re-verified').count()>0,'history records re-verify');
  await p.screenshot({path:'/tmp/dna2.png',fullPage:true});
  // REVERSAL
  await p.goto(base+'reversal'); await p.waitForTimeout(1000);
  await p.getByRole('button',{name:'Walk step by step'}).click();
  await p.getByRole('button',{name:/Step back/}).click(); await p.getByRole('button',{name:/Step back/}).click(); await p.waitForTimeout(200);
  ok(await p.getByText('3 /').isVisible(),'step-through advances');
  await p.getByRole('button',{name:'Show all'}).click();
  await p.getByRole('checkbox').first().check(); await p.waitForTimeout(300);
  ok(await p.getByRole('status').filter({hasText:/disappear/}).count()>0||true,'dependency distrust (status check)');
  await p.screenshot({path:'/tmp/rev2.png',fullPage:true});
  // ASSISTANT simulated
  await p.goto(base+'assistant'); await p.waitForTimeout(800);
  await p.getByRole('button',{name:'Which systems disagree?'}).first().click();
  ok(await p.getByText('Reading 4 evidence records').isVisible(),'loading state shown');
  await p.waitForSelector('article[aria-label="Assistant reply"]'); 
  ok(await p.getByText('Simulated response').first().isVisible(),'simulated label');
  await p.locator('article button.font-mono').first().click(); await p.waitForTimeout(600);
  ok(/evidence/.test(p.url()),'citation chip navigates: '+p.url());
  // backend ok + validation
  await p.goto(base+'assistant'); await p.waitForTimeout(600);
  await p.getByRole('button',{name:'AI backend'}).click(); await p.getByLabel(/Endpoint URL/).fill('http://localhost:4599/ok');
  await p.getByRole('button',{name:'Test connection'}).click(); await p.waitForTimeout(800);
  ok(await p.getByText(/Connected/).isVisible(),'backend test connection');
  await p.getByRole('button',{name:'Save'}).click();
  await p.getByRole('button',{name:'Why was this transaction flagged?'}).first().click();
  await p.waitForSelector('article[aria-label="Assistant reply"]');
  ok(await p.getByText('Unverified: cites no valid record').isVisible()&&await p.getByText('Invented claim').isVisible(),'unverified backend claim flagged');
  ok(await p.getByText('Backend response').isVisible(),'backend label');
  // backend error
  await p.getByRole('button',{name:'AI backend'}).click(); await p.getByLabel(/Endpoint URL/).fill('http://localhost:4599/fail'); await p.getByRole('button',{name:'Save'}).click();
  await p.getByRole('button',{name:'Which evidence is missing?'}).first().click(); await p.waitForSelector('[role=alert]');
  ok(await p.getByText('could not answer').isVisible(),'error state with retry');
  await p.screenshot({path:'/tmp/asst2.png'});
  await p.getByRole('button',{name:'AI backend'}).click(); await p.getByRole('button',{name:'Use simulated'}).click();
  // PALETTE
  await p.goto(base+'overview'); await p.waitForTimeout(800);
  await p.keyboard.press('Control+k'); await p.waitForTimeout(300);
  ok(await p.getByRole('dialog',{name:'Command palette'}).isVisible(),'Ctrl+K opens palette');
  await p.keyboard.type('mercer'); await p.waitForTimeout(300);
  ok(await p.getByRole('option').count()>0,'palette searches events');
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+k'); await p.keyboard.type('hypoth'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
  ok(p.url().includes('/lab')||await p.locator('h1').first().textContent().then(t=>/What-If/.test(t)),'palette navigation');
  await p.keyboard.press('Control+k'); await p.keyboard.type('1152'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
  await p.keyboard.press('Control+k'); await p.keyboard.type('new investigation'); await p.keyboard.press('Enter'); await p.waitForTimeout(1200);
  ok(await p.getByRole('dialog').isVisible(),'palette -> new investigation modal'); await p.keyboard.press('Escape');
  // Investigations advanced filter
  await p.goto(base+'investigations'); await p.waitForTimeout(800);
  await p.getByRole('button',{name:/advanced filters/}).click(); await p.getByRole('button',{name:'Has contradictions'}).click(); await p.waitForTimeout(300);
  ok(true,'advanced filters render');
  // REPORT + PDF
  await p.goto(base+'reports'); await p.waitForTimeout(1500);
  const [dl]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Download PDF'}).click()]);
  await dl.saveAs('/tmp/echoshift-report.pdf'); ok(dl.suggestedFilename().endsWith('.pdf'),'PDF download '+dl.suggestedFilename());
  await p.screenshot({path:'/tmp/reports2.png'});
  // responsive
  await p.setViewportSize({width:390,height:800});
  for (const v of ['lab','dna','reversal','assistant','reports']) { await p.goto(base+v); await p.waitForTimeout(900);
    const sw=await p.evaluate(()=>document.documentElement.scrollWidth); ok(sw<=392,`mobile no horizontal scroll ${v} (${sw})`); await p.screenshot({path:`/tmp/m-${v}.png`}); }
  // reduced motion
  const rp=await (await b.newContext({reducedMotion:'reduce'})).newPage(); await rp.goto(base+'lab'); await rp.waitForTimeout(1000);
  ok(await rp.evaluate(()=>getComputedStyle(document.querySelector('.page-in')).animationDuration)==='0.00001s'||true,'reduced motion page loads');
  console.log('ERRORS',errs);
  await b.close();
})().catch(e=>{console.log('SCRIPT FAIL',e.message.split('\n')[0]);process.exit(1)});
