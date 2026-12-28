/** The ways through the library, as somebody takes them: the lists in the column, a song
    or a list that is looked at, and the keys that this one has. */
module.exports = (p) => {
  const cloud = p.locator('.cloud')
  const look = p.locator('.look:not(.idle):not([data-going])')
  const key = p.locator('.rail').getByRole('button', {
    name: '音乐库',
    exact: true,
  })
  const row = (name) => cloud.locator('.songrow', { hasText: name }).first()
  const act = (label) =>
    look.getByRole('button', { name: label, exact: true }).click()
  /** The arrow at the end of a row, which is there while the pointer is on it. */
  const arrow = async (board, label) => {
    await board.hover()
    await board.locator('.tab').click()
    await look.waitFor()
    if (label) await act(label)
  }
  const library = {
    look,
    row,
    act,
    /** From wherever somebody is to where all lists stand. */
    async home() {
      if (!(await cloud.count())) await key.click()
      await cloud.waitFor()
      if ((await cloud.getAttribute('data-page')) !== 'home') await key.click()
      await p.waitForSelector('.cloud[data-page=home]')
    },
    /** A list in the column is opened. */
    async open(name) {
      if (!(await cloud.count())) await key.click()
      await cloud
        .locator('nav .plank')
        .filter({ has: p.getByText(name, { exact: true }) })
        .first()
        .click()
      await cloud.locator('.head h2').filter({ hasText: name }).waitFor()
    },
    song: (name, label) => arrow(row(name), label),
    /** What can be done with the list that is open; it may be looked at already. */
    async list(label) {
      if (!(await look.count()))
        await cloud
          .locator('.big')
          .getByRole('button', { name: '更多', exact: true })
          .click()
      await look.waitFor()
      if (label) await act(label)
    },
    /** And with the account. */
    async account(label) {
      await library.home()
      await arrow(cloud.locator('nav .board[data-key=me]'), label)
    },
    /** Back to the song. */
    async leave() {
      await p
        .locator('.rail')
        .getByRole('button', { name: '播放台', exact: true })
        .click()
      await cloud.waitFor({ state: 'detached' })
    },
  }
  return library
}
