import random
import string

def generate_strong_password(length=12):
    if length < 8:
        raise ValueError("Password length should be at least 8 characters.")

    # Define the character sets to be used, excluding '0', 'o', and 'O'
    lowercase = string.ascii_lowercase.replace('o', '')
    uppercase = string.ascii_uppercase.replace('O', '')
    digits = string.digits.replace('0', '')

    # Ensure the password has at least one character from each set
    password = [
        random.choice(lowercase),
        random.choice(uppercase),
        random.choice(digits)
    ]

    # Fill the rest of the password length with random choices from all sets
    all_characters = lowercase + uppercase + digits
    password += random.choices(all_characters, k=length-3)

    # Shuffle the list to ensure randomness and then join to make a string
    random.shuffle(password)
    return ''.join(password)

# Example usage
for _ in range(12):
    passww = generate_strong_password(8)
    print(passww)