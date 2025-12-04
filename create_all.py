from app import db, app, bcrypt
from datetime import datetime
from model import Backup, User
with app.app_context():
    db.drop_all()
    db.create_all()
    date_object = datetime.now()
    date_object = date_object.strftime("%Y-%m-%d %H:%M:%S")
    
    db.session.add(Backup(child_date = date_object, user_date=date_object))
    
    password = 'UHDXfCj+p+q0'
    db.session.add(User(username='superadmin', password=bcrypt.generate_password_hash(password).decode('utf-8'), role='SUPERADMIN'))
    db.session.add(User(username='kelurahan', password=bcrypt.generate_password_hash('kelurahan').decode('utf-8'), role='KELURAHAN'))
    db.session.commit()