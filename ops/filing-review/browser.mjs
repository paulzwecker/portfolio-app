import { chromium } from "playwright";
import fs from "node:fs";
import assert from "node:assert/strict";
const source=fs.readFileSync("/tmp/verified-filing-history.json","utf8");
const browser=await chromium.launch({headless:true});
try{
for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:850}});
  await page.route("**/api/research/companies/*/filing-history",route=>route.fulfill({contentType:"application/json",body:source}));
  await page.goto("http://127.0.0.1:3000/verify-filing-history");
  await page.getByRole("button",{name:"Inspect quarterly filing history"}).click();
  const selector=page.getByLabel("Reported metric");
  await selector.selectOption("us-gaap:MarketingExpense");
  const cell=page.getByRole("link",{name:"2588000000",exact:true}).first();
  await cell.waitFor();
  assert((await cell.getAttribute("href")).endsWith("#f-192"));
  await page.getByText("Filing excerpt",{exact:true}).first().click();
  assert(await page.locator("q").first().isVisible());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"horizontal overflow at "+width);
  await page.getByRole("button",{name:"Close filing history"}).click();
  assert(await selector.count()===0);
  console.log("Verified filing explorer at width",width);
  await page.close();
}
}finally{await browser.close();}
