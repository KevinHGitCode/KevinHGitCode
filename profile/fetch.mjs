// Reads public GitHub data with GITHUB_TOKEN and writes profile/data/github.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('No GITHUB_TOKEN: skipping fetch, the cards will show sample data.');
  process.exit(0);
}

const to = new Date();
const from = new Date(to.getTime() - 365 * 864e5);
const query = `query($login:String!,$from:DateTime!,$to:DateTime!){
  user(login:$login){
    followers{totalCount}
    contributionsCollection(from:$from,to:$to){
      totalCommitContributions totalPullRequestContributions totalIssueContributions
      contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount weekday } } }
    }
    repositories(ownerAffiliations:OWNER,isFork:false,first:100){
      totalCount
      nodes{ stargazerCount languages(first:10,orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name } } } }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
  body: JSON.stringify({ query, variables: { login: cfg.username, from: from.toISOString(), to: to.toISOString() } }),
});
const json = await res.json();
if (!res.ok || json.errors || !json.data?.user) {
  console.error('GitHub API error:', res.status, JSON.stringify(json.errors ?? json).slice(0, 300));
  process.exit(1);
}
const u = json.data.user;
const cc = u.contributionsCollection;
const langs = {};
let stars = 0;
for (const r of u.repositories.nodes) {
  stars += r.stargazerCount;
  for (const e of r.languages.edges) langs[e.node.name] = (langs[e.node.name] ?? 0) + e.size;
}
const out = {
  fetchedAt: to.toISOString(),
  followers: u.followers.totalCount,
  commits: cc.totalCommitContributions,
  prs: cc.totalPullRequestContributions,
  issues: cc.totalIssueContributions,
  stars,
  repos: u.repositories.totalCount,
  total: cc.contributionCalendar.totalContributions,
  days: cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays),
  langs,
};
fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
fs.writeFileSync(path.join(dir, 'data', 'github.json'), JSON.stringify(out));
console.log(`Saved: ${out.total} contributions, ${out.repos} repos, ${Object.keys(langs).length} languages.`);
