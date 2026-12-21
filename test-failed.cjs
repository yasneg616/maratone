/** What the player looked like when a check failed; the error goes on. */
module.exports = async (app, name, error) => {
  try {
    const page = await app.firstWindow()
    console.log(
      'Failed at',
      await page.evaluate(() => {
        const a = document.querySelector('audio')
        return {
          title: document.querySelector('h1')?.textContent,
          audio: a && [a.currentTime, a.duration, a.paused],
          heart: document
            .querySelector('.heart')
            ?.outerHTML.replace(/<svg.*?<\/svg>/g, ''),
          message: document.querySelector('output')?.textContent,
          classes: document.documentElement.className,
        }
      }),
    )
    await page.screenshot({
      path: 'test-output/' + name + '-failed.png',
      timeout: 20000,
    })
  } catch {}
  throw error
}
