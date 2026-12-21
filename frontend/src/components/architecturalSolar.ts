export function dateInputValueForTimeZone(timeZone: string, instant: Date = new Date()): string {
    const parts = new Intl.DateTimeFormat('en', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(instant)
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
    return `${values.year}-${values.month}-${values.day}`
}

/** Minutes ahead of UTC for a time zone on a given date, e.g. 330 for Asia/Kolkata. */
export function utcOffsetMinutes(timeZone: string, instant: Date = new Date()): number {
    const name = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' })
        .formatToParts(instant).find(part => part.type === 'timeZoneName')?.value ?? 'GMT'
    const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name)
    return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0
}

export type SolarSite = { latitude: number, longitude: number, utcOffsetMinutes: number }

/** Approximate sun elevation and azimuth at a site for a local clock hour. */
export function solarPosition(solarDate: string, solarHour: number, site: SolarSite) {
    const rad = Math.PI / 180
    const date = new Date(`${solarDate}T00:00:00Z`)
    const day = Math.floor((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400000) + 1
    const gamma = 2 * Math.PI / 365 * (day - 1 + (solarHour - 12) / 24)
    const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma))
    const dec = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma) - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma)
    const lat = site.latitude * rad
    const ha = ((solarHour * 60 + eq + 4 * site.longitude - site.utcOffsetMinutes) / 4 - 180) * rad
    const elevation = Math.asin(Math.max(-1, Math.min(1, Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)))) / rad
    const azimuth = (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) / rad + 180) % 360
    return { elevation, azimuth }
}
