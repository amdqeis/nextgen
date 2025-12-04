from flask_login import UserMixin, current_user
from app import login_manager, db
from enum import Enum
from functools import wraps
from flask import redirect, flash
from datetime import datetime

@login_manager.user_loader
def load_user(uid):
    return User.query.get(int(uid))

class Role(Enum):
    USER = 'USER'
    KELURAHAN = 'KELURAHAN'
    SUPERADMIN = 'SUPERADMIN'
    RW1 = 1
    RW2 = 2
    RW3 = 3
    RW4 = 4
    RW5 = 5
    RW6 = 6
    RW7 = 7
    RW8 = 8
    RW9 = 9
    RW10 = 10
    RW11 = 11
    RW12 = 12

class DataKependudukan(Enum):
    YES = 'YA'
    NO = 'TIDAK'

class Gender(Enum):
    L = 'Laki-laki'
    P = 'Perempuan'

class User(db.Model, UserMixin):
    __tablename__ = 'user'

    def get_id(self):
        return self.uid
    
    uid = db.Column(db.Integer, primary_key=True)   
    username = db.Column(db.VARCHAR(20), unique=True)
    email = db.Column(db.String(50), unique=True)
    password = db.Column(db.String)
    role = db.Column(db.Enum(Role), nullable=False, default=Role.USER)


class Child(db.Model, UserMixin):
    __tablename__ = 'child'
    
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.VARCHAR(100))
    nik = db.Column(db.VARCHAR(50))
    gender = db.Column(db.Enum(Gender), nullable=False)
    date_of_birth = db.Column(db.Date)
    parrent = db.Column(db.VARCHAR(100))
    address = db.Column(db.String)
    rt = db.Column(db.Integer)
    rw = db.Column(db.Integer)
    akte = db.Column(db.Enum(DataKependudukan), nullable=False, default=DataKependudukan.NO)
    kia = db.Column(db.Enum(DataKependudukan), nullable=False, default=DataKependudukan.NO)
    ktp = db.Column(db.Enum(DataKependudukan), nullable=False, default=DataKependudukan.NO)
    
    def __repr__(self):
        return f'<{self.name} {self.id}>'
    
class Backup(db.Model):
    __tablename__ = 'backup'

    id = db.Column(db.Integer, primary_key=True)
    child_date = db.Column(db.DateTime)
    user_date = db.Column(db.DateTime)
    
class AuditLog(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    table_name = db.Column(db.String(50))
    operation = db.Column(db.String(50))
    old_data = db.Column(db.String(500))
    new_data = db.Column(db.String(500))
    changed_at = db.Column(db.DateTime, default=datetime.utcnow)

def admin_required(f):
    @wraps(f)
    def decorator_function(*args, **kwargs):
        access = ['KELURAHAN', 'SUPERADMIN']
        
        if not current_user.is_authenticated:
            flash('You need to login to access this page')
            return redirect('home')
        if current_user.role.name not in access:
            return '<h1>You Don\'t have permission here</h1>'
        return f(*args, **kwargs)
    return decorator_function

def super_admin_requred(f):
    @wraps(f)
    def decorator_function(*args, **kwargs):
        if not current_user.is_authenticated:
            flash('You need to login to access this page')
            return redirect('login')
        if current_user.role.name != 'SUPERADMIN':
            return '<h1>You Don\'t have permission here</h1>'
        return f(*args, **kwargs)
    return decorator_function