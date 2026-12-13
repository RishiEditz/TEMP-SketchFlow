"""__TITLE__ — number guessing game. Made with SketchFlow."""
import math
import os
import random

# SKETCHFLOW_SEED keeps the in-app preview consistent between replays; in a normal terminal it is unset.
random.seed(os.environ.get("SKETCHFLOW_SEED"))

RANGES = {"1": 10, "2": 50, "3": 100, "4": 1000}
LEVELS = {"1": ("Easy", None), "2": ("Normal", 2), "3": ("Hard", 0)}


def ask_number(prompt, low, high):
    while True:
        text = input(prompt).strip()
        if text.lstrip("-").isdigit() and low <= int(text) <= high:
            return int(text)
        print(f"Please type a whole number from {low} to {high}.")


def ask_choice(prompt, options):
    while True:
        choice = input(prompt).strip()
        if choice in options:
            return choice
        print(f"Type {', '.join(options)}.")


def heat(gap):
    if gap <= 0.01:
        return "boiling hot!"
    if gap <= 0.05:
        return "hot!"
    if gap <= 0.12:
        return "warm"
    if gap <= 0.3:
        return "cool"
    return "cold"


def play(maximum, extra):
    """One round. Returns the number of tries on a win, or None when the tries run out."""
    limit = None if extra is None else math.ceil(math.log2(maximum)) + extra
    secret = random.randint(1, maximum)
    low, high, tries, last_gap, tried = 1, maximum, 0, None, set()
    print(f"\nI'm thinking of a number between 1 and {maximum}." + (f" You have {limit} tries." if limit else ""))
    while True:
        guess = ask_number(f"Your guess ({low}-{high}): ", 1, maximum)
        if guess in tried:
            print(f"You already tried {guess}.")
            continue
        if not low <= guess <= high:
            print(f"You already know it is between {low} and {high}.")
            continue
        tried.add(guess)
        tries += 1
        if guess == secret:
            print(f"Yes! It was {secret}. You got it in {tries} {'try' if tries == 1 else 'tries'}.")
            return tries
        gap = abs(guess - secret)
        trend = "" if last_gap is None else " Warmer than last time." if gap < last_gap else " Colder than last time." if gap > last_gap else ""
        last_gap = gap
        if guess < secret:
            low = guess + 1
            print(f"Higher than {guess} — {heat(gap / maximum)}{trend}")
        else:
            high = guess - 1
            print(f"Lower than {guess} — {heat(gap / maximum)}{trend}")
        if limit and tries >= limit:
            print(f"Out of tries — the number was {secret}.")
            return None
        if limit:
            print(f"{limit - tries} {'try' if limit - tries == 1 else 'tries'} left.")


def main():
    print("=== __TITLE__ ===")
    played = won = streak = 0
    best = {}
    while True:
        maximum = RANGES[ask_choice("Pick a range — 1) 1-10  2) 1-50  3) 1-100  4) 1-1000: ", list(RANGES))]
        name, extra = LEVELS[ask_choice("Difficulty — 1) Easy (unlimited)  2) Normal  3) Hard: ", list(LEVELS))]
        tries = play(maximum, extra)
        played += 1
        if tries is None:
            streak = 0
        else:
            won += 1
            streak += 1
            if maximum not in best or tries < best[maximum]:
                best[maximum] = tries
                print(f"That's your best score for 1-{maximum}!")
        print(f"Played {played} · won {won} ({round(won / played * 100)}%) · streak {streak} · {name}")
        if input("Play again? (y/n): ").strip().lower() not in ("y", "yes"):
            print("Thanks for playing!")
            break


if __name__ == "__main__":
    main()
