# SmartFlood & Climate Care

**English** | [ภาษาไทย](README.th.md)

An interactive prototype of a climate insurance app for drivers in Bangkok. It warns you before your parking spot floods, guides you to higher ground, and pays compensation automatically if you could not move in time. It also covers days with hazardous PM2.5.

Made as an entry for Thaivivat Innovation Camp 5.

**[Try the live demo](https://smartflood-climate-care.vercel.app)**

![The app in a phone frame beside the simulation control panel](docs/images/overview.png)

> **This is a prototype.** Rain, dust, GPS, parking spaces, prices and payouts are all simulated in the browser. There is no backend, no trained AI model, no smart contract and no real payment. It is a student concept, not an official Thaivivat Insurance product.

## Screens

The app interface is in Thai.

| Early warning | Automatic payout | On/off plan |
|---|---|---|
| ![Countdown to flooding and a route to safe parking](docs/images/alert.png) | ![Payout timeline, completed](docs/images/payout.png) | ![Coverage switch and packages](docs/images/plan.png) |

- **Radar:** risk map, current flood and dust scores, and a 3-hour forecast.
- **Alerts:** countdown until flooding, nearby safe parking and simulated navigation. Moving the car in time earns 150 points.
- **Payout:** shows both conditions being checked, then the transfer.
- **My plan:** coverage set to automatic, on or off, plus a cost comparison.

## Run it

You need Node.js 20.19 or later in the 20.x line, or 22.12 or later.

```bash
npm install
npm run dev
```

Open the address shown in the terminal. To make a production build, run `npm run build`, then `npm run preview` to check it.

## Try the demo

Use the Simulation Control Panel beside the phone. On a small screen, open it with the **จำลอง** button at the top right.

1. **Preset 1, normal:** the status is green and coverage is on standby.
2. **Preset 2, early warning:** the countdown starts at about 1 hour 7 minutes. Press the green navigation button to move the car and earn points.
3. **Preset 3, flood above the threshold:** the timeline runs for a few seconds and ends with a ฿1,500 payout.
4. **No false claims:** run preset 3 again and move the car to a Safe Zone while the check is running. The claim is cancelled because the second condition is no longer met.

## How it works

### Risk score (0 to 100)

```text
FloodScore = 100 × min(1, 0.50·R/100 + 0.20·Overload + 0.30·V)
Overload   = clamp((R − 30) / 60, 0, 1)
Risk       = max(FloodScore, DustScore)
```

- `R` is rainfall in mm per hour.
- `V` is how flood-prone the location is, from 0 to 1. The low-lying street uses 0.9 and the parking building uses 0.1.
- `DustScore` follows Thailand's PM2.5 colour bands. A reading of 37.5 µg/m³ scores 39, and 75 µg/m³ scores 70.

| Score | Level |
|---|---|
| Below 40 | Safe |
| 40 to 69 | Watch. Automatic coverage switches on |
| 70 and above | Danger |

### Payout rules

A payout needs both conditions, and coverage must be on.

| Event | Condition 1 | Condition 2 | Payout |
|---|---|---|---|
| Flood | Rain of 80 mm/h or more | Car stays in the red zone for 30 minutes | ฿1,500 |
| Dust | PM2.5 above 75 µg/m³ | User stays in the area for 6 hours | ฿500 |

The demo shortens both waiting times to a few seconds. For dust, it assumes the user is in the area.

The formula weights, prices and payout amounts are the team's starting assumptions. They have not been calibrated on real data or reviewed by an actuary. Most are in `CFG` at the top of `src/App.jsx`.

## Project structure

```text
src/App.jsx          risk formulas, claim logic and all screens
src/main.jsx         entry point and fonts
src/index.css        Tailwind setup and animations
tailwind.config.js   colours
docs/images/         screenshots
```

Built with React, Vite, Tailwind CSS and lucide-react.
