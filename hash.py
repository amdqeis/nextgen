from app import bcrypt

password = 'NYd27hPg'

print(bcrypt.generate_password_hash(password).decode('utf-8'))