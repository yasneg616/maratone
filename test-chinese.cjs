/** The tests know every key by its Chinese name, and the player speaks the
    language of the computer it runs on until somebody chooses another. */
module.exports = async (page) => {
  await page.waitForSelector('header', { state: 'attached' })
  await page.evaluate(() => {
    localStorage.setItem('maratone-language', 'zh-CN')
    window.dispatchEvent(new Event('maratone-language'))
  })
}
