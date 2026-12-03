---
title: What is XIRR, and why it beats a simple return
description: XIRR is the annualised return that accounts for when money went in and out, not just how much. How it is calculated, what it ignores, and where it misleads.
related: quality-score, cas-statement
---

# What is XIRR?

XIRR — the extended internal rate of return — is the single annual growth rate that would turn every deposit you made into the balance you have today, given the dates each one landed on.

It answers a question a simple percentage cannot: **what did my money actually earn, given that I added to it at irregular times and in irregular amounts?**

## Why a simple return is not enough

Suppose you invest ₹1,00,000, and a year later the account is worth ₹1,10,000. That is a 10% return, and no method disagrees.

Now suppose you added ₹50,000 of that halfway through the year. The account grew by ₹10,000 on money that was not all present for the full period. A simple gain-over-cost calculation still reports 10%, but your money did not earn 10% a year — it earned more, because part of it only had six months to work.

Reverse it, and the distortion flips: money added late in a good year makes a simple return look better than the rate you actually achieved.

The more often you contribute — a monthly SIP, an irregular top-up, a partial withdrawal — the further a simple return drifts from the truth. XIRR exists to remove that distortion.

## How it is calculated

XIRR treats your account as a series of dated cash flows and solves for the rate that makes them balance. Formally, it finds the rate **r** where:

> Σ amount(i) ÷ (1 + r) ^ (days(i) ÷ 365) = 0

Each flow is discounted by how long it has been invested. A deposit from five years ago is discounted over five years; one from last month, over a month. The rate that drives the total to zero is the rate your money compounded at.

There is no closed-form solution, so it has to be found numerically. Dhan-X scans a wide range of rates for the point where the sign changes, then narrows in by bisection with a guarded Newton step — an approach that stays stable whether the answer is a near-total loss or a hundredfold gain.

The same method runs in two places on Dhan-X: the [XIRR calculator](https://app.dhan-x.com) for a whole portfolio, and the [property XIRR calculator](/calculators/property-xirr) for a single property, where the cash flows are rent, maintenance and eventual sale rather than deposits.

## What counts as a cash flow, and what does not

This is where most hand-built XIRR spreadsheets go wrong. Only money **crossing the boundary of the account** matters:

- **Money in** — deposits and contributions from your own pocket. Entered as negative.
- **Money out** — withdrawals and distributions back to you. Entered as positive.
- **Today's balance** — the current value of the account, dated today, entered as a final positive flow.

Everything that happens *inside* the account is ignored: buys, sells, dividends, interest, fees and reinvestments. None of them change how much of *your* money is committed. A dividend that is reinvested never reaches your pocket, so it is not a cash flow — its effect already shows up in the balance.

## The mistake that quietly breaks the number

**XIRR needs the full history, from the day the account was opened.**

Start the series from a statement that begins midway and the figure will be wrong — it treats the opening balance as though it were a fresh deposit on that date, erasing every year of compounding before it. Depending on whether the earlier period was good or bad, the result can be flattering or punishing, and nothing in the output signals that anything is missing.

If you only have partial history, the honest move is to treat the result as a rate for that window, not as your lifetime return.

## Where XIRR still misleads

It is a measure of *your* timing as much as the investment's quality. Two people in the same fund can post very different XIRRs purely because of when they bought. That makes XIRR excellent for judging your own outcome, and a poor tool for comparing one fund against another — for that, compare the funds' own returns over identical periods.

It is also unstable over very short windows. A few weeks of data can produce an annualised figure in the hundreds of percent, which is arithmetically correct and practically meaningless.

## Common questions

### Is XIRR the same as CAGR?

No. CAGR assumes one lump sum in at the start and one value out at the end, with nothing added in between. XIRR handles any number of flows on any dates. Where there is a single investment and no later contributions, the two agree.

### Why does my XIRR differ from the return my broker shows?

Usually because you are measuring different things. A platform often shows the fund's own return over a fixed window; XIRR measures what your particular pattern of contributions earned. Different starting dates and different treatment of dividends will also move the figure.

### Can XIRR be negative?

Yes — it simply means the balance is worth less than the money you put in, annualised over the period it was invested.

### What is a good XIRR?

There is no universal threshold. It is only meaningful against an alternative you could actually have chosen over the same period, such as a broad index fund or a fixed deposit. A number with no benchmark beside it tells you very little.
