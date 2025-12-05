#!/bin/bash

##########################################
# CONFIG
##########################################

APP_NAME="nextgen"                           # nama aplikasi
DOMAIN="nextgen.cipamokolan.id"             # domain utama
GIT_REPO="https://github.com/Azriel1605/nextgen.git" # url repo github
PROJECT_DIR="/var/www/$APP_NAME"
SERVICE_FILE="/etc/systemd/system/$APP_NAME.service"
NGINX_CONF="/etc/nginx/sites-available/$APP_NAME"
VENV_DIR="$PROJECT_DIR/venv"

##########################################
echo "=== DEPLOY $APP_NAME START ==="
##########################################

# --- Update / clone project ---
if [ -d "$PROJECT_DIR" ]; then
    echo ">>> Folder sudah ada, pulling update dari GitHub..."
    cd "$PROJECT_DIR" || exit
    git pull
else
    echo ">>> Clone repo pertama kali..."
    git clone "$GIT_REPO" "$PROJECT_DIR"
fi


# --- Setup Python venv ---
echo ">>> Membuat venv jika belum ada..."
if [ ! -d "$VENV_DIR" ]; then
    python3 -m venv "$VENV_DIR"
fi

echo ">>> Aktivasi venv"
source "$VENV_DIR/bin/activate"

echo ">>> Install dependencies"
pip install --upgrade pip
pip install -r "$PROJECT_DIR/requirements.txt"


# --- Buat WSGI file jika belum ada ---
if [ ! -f "$PROJECT_DIR/wsgi.py" ]; then
    echo ">>> Membuat wsgi.py"
    cat <<EOF > "$PROJECT_DIR/wsgi.py"
from app import app

if __name__ == "__main__":
    app.run()
EOF
fi


##########################################
# SYSTEMD GUNICORN SERVICE
##########################################

echo ">>> Membuat systemd service untuk Gunicorn"

cat <<EOF | sudo tee $SERVICE_FILE
[Unit]
Description=Gunicorn service for $APP_NAME
After=network.target

[Service]
User=www-data
Group=www-data
WorkingDirectory=$PROJECT_DIR
Environment="PATH=$VENV_DIR/bin"
ExecStart=$VENV_DIR/bin/gunicorn --workers 3 --bind 127.0.0.1:5000 wsgi:app

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl restart "$APP_NAME"
sudo systemctl enable "$APP_NAME"


##########################################
# NGINX CONFIG
##########################################

echo ">>> Mengatur Nginx untuk domain $DOMAIN"

cat <<EOF | sudo tee $NGINX_CONF
server {
    listen 80;
    server_name $DOMAIN;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF

sudo ln -sf "$NGINX_CONF" /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl restart nginx

##########################################
# SSL / CERTBOT
##########################################

echo ">>> Mengatur Certbot SSL"
sudo certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m admin@$DOMAIN


##########################################
echo "=== DEPLOY $APP_NAME DONE ==="
##########################################
