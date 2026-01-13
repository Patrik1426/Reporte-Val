# Obras Públicas - Sistema de Gestión

Sistema de gestión de obras públicas con frontend React y backend Django.

## Requisitos Previos

- **Node.js** (v18 o superior)
- **Python** (v3.8 o superior)
- **npm** o **yarn**

## Instalación y Configuración

### Backend (Django)

1. Navega a la carpeta `backend`:
cd backend

## Crea un entorno Virtual 
# Windows
python -m venv venv
venv\Scripts\activate

# Linux/Mac
python3 -m venv venv
source venv/bin/activate

## Instala las dependencias 
pip install -r requirements.txt

## Ejecuta las migraciones:
python manage.py migrate

## Inicia el servidor Django 
python manage.py runserver

## Para el fronted usa 
npm install 
## Después sigue con  
npm run dev