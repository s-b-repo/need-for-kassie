// Transverse Mercator used by the street tiles (Krüger series, third order in n).
// Game space: x = east, z = −north, one unit per metre. Heading 0 faces north and grows clockwise.
const { sin, cos, sinh, cosh, atan2, atanh, asin, sqrt, PI } = Math
const rad = PI / 180

export function projection({ lat0, lon0, k = 1, a = 6378137, rf = 298.257223563 }) {
  const f = 1 / rf,
    n = f / (2 - f),
    A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64),
    e = (2 * sqrt(n)) / (1 + n)
  const alpha = [n / 2 - (2 / 3) * n ** 2 + (5 / 16) * n ** 3, (13 / 48) * n ** 2 - (3 / 5) * n ** 3, (61 / 240) * n ** 3]
  const beta = [n / 2 - (2 / 3) * n ** 2 + (37 / 96) * n ** 3, (1 / 48) * n ** 2 + (1 / 15) * n ** 3, (17 / 480) * n ** 3]
  const delta = [2 * n - (2 / 3) * n ** 2 - 2 * n ** 3, (7 / 3) * n ** 2 - (8 / 5) * n ** 3, (56 / 15) * n ** 3]
  function raw(lat, lon) {
    const phi = lat * rad,
      lam = (lon - lon0) * rad
    const t = sinh(atanh(sin(phi)) - e * atanh(e * sin(phi)))
    const xi = atan2(t, cos(lam)),
      eta = atanh(sin(lam) / sqrt(1 + t * t))
    let x = eta,
      y = xi
    for (let j = 1; j <= 3; j++) {
      y += alpha[j - 1] * sin(2 * j * xi) * cosh(2 * j * eta)
      x += alpha[j - 1] * cos(2 * j * xi) * sinh(2 * j * eta)
    }
    return [k * A * x, k * A * y]
  }
  const north0 = raw(lat0, lon0)[1]
  return {
    // Latitude and longitude in degrees to metres east and north of the origin.
    forward(lat, lon) {
      const [x, y] = raw(lat, lon)
      return [x, y - north0]
    },
    inverse(x, y) {
      const xi = (y + north0) / (k * A),
        eta = x / (k * A)
      let xp = xi,
        ep = eta
      for (let j = 1; j <= 3; j++) {
        xp -= beta[j - 1] * sin(2 * j * xi) * cosh(2 * j * eta)
        ep -= beta[j - 1] * cos(2 * j * xi) * sinh(2 * j * eta)
      }
      const chi = asin(sin(xp) / cosh(ep))
      let phi = chi
      for (let j = 1; j <= 3; j++) phi += delta[j - 1] * sin(2 * j * chi)
      return [phi / rad, lon0 + atan2(sinh(ep), cos(xp)) / rad]
    },
    // Game coordinates.
    world(lat, lon) {
      const [x, y] = this.forward(lat, lon)
      return [x, -y]
    },
    geo(x, z) {
      return this.inverse(x, -z)
    },
  }
}
