# Impostype

**An AI learns your typing rhythm. Your friends try to pass as you.**

![Someone copies Maya's typing. Maya's letters are blue, theirs are red, and where they match the ink turns black](demo.gif)

Type one line five times. You get a print of how you type: each letter is as wide as you held its key, and each gap is as long as you waited. Then send a link and dare a friend to type the line the way you do.

**[Play it](https://ayazai.github.io/impostype/)**. Nothing to install, no account, no API key. Works with a keyboard, or on a phone with the on-page keys.

## Things to try

- Pass as a friend. Their letters are blue, yours are red, and a good forgery turns black. Press Listen first: you can hear the rhythm.
- Pass as a robot. Typing perfectly evenly is harder than it sounds.
- Type your own line again and see whether the AI knows you.
- Let the AI type something as you. A small network trains on the five lines you just typed and guesses how you would type a new sentence.

## What a challenge link gives away

Typing rhythm is personal: some companies use it to recognise people. So:

- There is no server. The page never sends your typing anywhere, and it forgets you when you close it.
- A challenge link contains your nickname, the number of the sentence, whether you used a keyboard or a phone, and four numbers for each key: your usual hold, your usual wait, and how much each varies. All of it sits after the `#`, which browsers don't send to the website.
- Anyone who has the link can read those numbers and imitate that one line. The page says so before you share it.
- Links only work with the four sentences built into the page, so a link can't leak something you wrote.

## How it works

**The judge** is a network with 665 numbers. For every key it looks at how far your hold and wait are from the owner's, before and after correcting for overall speed, and how steady the owner is on that key. It averages its notes over the whole line and gives one score. 50% or more passes. The percentage is a score, not a probability.

It was trained on 85 people from the [BKSD](https://github.com/ntwaijry/BKSD) data set. Half of the impostors it practised on were adjusted to try harder: typing at the owner's speed, or partway to their rhythm.

**The test** used 51 other people, from the [CMU keystroke benchmark](https://www.cs.cmu.edu/~keystroke/), who were never used for training:

| Who types | How often they pass |
|---|---|
| The owner | 88% |
| Someone else, typing normally | 6% |
| Someone else, slowed or sped up to the owner's pace | 12% |

The classic method, scaled Manhattan distance, makes 10.0% errors on ordinary impostors and 17.8% on the ones at the right pace. The judge makes 9.0% and 12.0%. (These are equal error rates, on five lines of learning.)

What that doesn't tell you:

- Those people all typed one short password. How well the judge does on the sentences here hasn't been measured, and neither has phone typing.
- Real friends listen to your rhythm and practise. Expect them to pass more often than the table says. That is the fun part.
- The AI that types as you is a guess from about 140 key presses. I haven't measured how close it gets.
- A program that has your link can copy you easily. This is a game. Don't use it to protect anything.

## Run it yourself

Download the folder and open `index.html`. To check the numbers, use Node 18 or later:

```
node test.js
node test.js DSL-StrongPasswordData.csv
```

The second one needs the CMU file, which isn't included here.

| File | What it does |
|---|---|
| `model.js` | learning a rhythm, the judge, the clues, the link, the AI typist |
| `judge.js` | the trained network |
| `letters.js` | letter shapes, made by `tools/letters.py` |
| `page.js`, `index.html` | the page |
| `train/` | how the judge was trained (Python, JAX) |

Tested in Chrome on a computer and at phone size. The typing in the demo is simulated.

## Related work

[Typing Twin](https://github.com/yuliiaharel/Keystroke-Dynamics) is a party game on the same idea, with live rooms and rhythms drawn as rings. [Keyprint](https://github.com/rahul-sahu/keystroke-dynamics) checks your own rhythm in the browser. Both score with the classic method. Impostype has a trained judge, prints rhythm as lettering, and needs no server for challenges.

## Credits

Code: MIT. Font: [Anybody](https://github.com/Etcetera-Type-Co/Anybody), SIL Open Font License. Training data: BKSD by Najwa Altwaijry, MIT. Test data: Kevin Killourhy and Roy Maxion, "Comparing Anomaly-Detection Algorithms for Keystroke Dynamics", DSN 2009.
