const indexPath = new URL('../index.html', import.meta.url).pathname.replace(/^\/(?=[a-z]:\/)/i, '');
const indexModule = `/@fs/${indexPath}?url&import`;

export async function projectWebStatus(url) {
  const options = { redirect: 'manual', signal: AbortSignal.timeout(2000) };
  try {
    const page = await fetch(url, options);
    if (!page.ok || !(await page.text()).includes('<title>DEVFOLIO</title>')) return 'occupied';

    // Only a Vite server rooted at this checkout maps its absolute index path to /index.html.
    const module = await fetch(new URL(indexModule, url), options);
    const sameRoot = module.ok && /^export default ["']\/index\.html["']/m.test(await module.text());
    return sameRoot ? 'project' : 'occupied';
  } catch (error) {
    return error.cause?.code === 'ECONNREFUSED' ? 'available' : 'occupied';
  }
}
