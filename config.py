from datetime import timedelta
class Config:
    SECRET_KEY = 'your_secret_key'
    SQLALCHEMY_DATABASE_URI = 'postgresql://key:A9fK7nd2/S;Lm+Q4g&h8-Tc0.?@148.230.99.88:5432/nextgen'
    # SQLALCHEMY_DATABASE_URI = 'postgresql://Azriel:Norch1605@localhost/Data Paar'
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SESSION_PERMANENT = False
    PERMANENT_SESSION_LIFETIME = timedelta(minutes=30)
    SESSION_TYPE = 'filesystem'
    MAIL_SERVER = 'smtp.gmail.com'
    MAIL_PORT = 587
    MAIL_USERNAME = 'datapaaredi@gmail.com'
    MAIL_PASSWORD = 'hwbs dfcl bpph ndda'
    MAIL_DEFAULT_SENDER = ('Data Paaredi', 'datapaaredi@gmail.com')
    MAIL_USE_TLS = True
    MAIL_USE_SSL = False