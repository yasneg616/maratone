/** The tests know every key by its Chinese name, and the player speaks the
    language of the computer it runs on until somebody chooses another. And they
    do not watch the opening each time: that is what opening-test.cjs is for, and
    welcome-test.cjs for the first page. */
module.exports = async (page) => {
  await page.waitForSelector('header', { state: 'attached' })
  await page.evaluate(() => {
    localStorage.setItem('maratone-language', 'zh-CN')
    window.dispatchEvent(new Event('maratone-language'))
    localStorage.setItem('opening', 'off')
    localStorage.setItem('welcome', 'done')
    window.dispatchEvent(new Event('storage'))
  })
}
