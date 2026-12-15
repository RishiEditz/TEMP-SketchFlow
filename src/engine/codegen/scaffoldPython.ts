// Python, Flask and Django project templates.
import type { Files, ScaffoldContext } from './shared';
import { esc } from './shared';
import { integrationEnv } from '../integrations';

const pyRepr = (v: unknown): string => {
  if (v === null || v === undefined) return 'None';
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(pyRepr).join(', ') + ']';
  return '{' + Object.entries(v as Record<string, unknown>).map(([k, x]) => `${JSON.stringify(k)}: ${pyRepr(x)}`).join(', ') + '}';
};

function schemaPy(ctx: ScaffoldContext) {
  const lines = ctx.entities.map((e) => `    {\n        "key": ${JSON.stringify(e.key)},\n        "name": ${JSON.stringify(e.name)},\n        "plural": ${JSON.stringify(e.plural)},\n        "fields": [\n${e.fields.map((f) => `            ${pyRepr({ name: f.name, label: f.label, type: f.type, required: !!f.required })},`).join('\n')}\n        ],\n    },`);
  return `"""Data model for the generated app. Field names are safe identifiers (letters, digits, _)."""\n\nAPP_TITLE = ${JSON.stringify(ctx.title)}\nFEATURES = ${pyRepr(ctx.req.features)}\n\nENTITIES = [\n${lines.join('\n')}\n]\n\nENTITY_BY_KEY = {e["key"]: e for e in ENTITIES}\n`;
}

// ------------------------------ Python CLI ------------------------------

export function pythonFiles(ctx: ScaffoldContext): Files {
  const files: Files = {};
  const withWorkflow = Boolean(ctx.workflowPy);
  files['requirements.txt'] = '# No third-party packages are required.\n';
  if (withWorkflow) files['workflow.py'] = ctx.workflowPy!;
  if (!ctx.entities.length) {
    files['main.py'] = withWorkflow
      ? `"""${ctx.title} — runs the workflow generated from the flowchart."""\nfrom workflow import run_workflow\n\n\nif __name__ == "__main__":\n    try:\n        run_workflow()\n    except EOFError:\n        print("\\n[input ended]")\n    except ValueError as exc:\n        print(f"Error: {exc}")\n`
      : `"""${ctx.title} — starter program."""\n\n\ndef main():\n    print(${JSON.stringify(ctx.title)})\n    print("TODO: implement the program logic.")\n\n\nif __name__ == "__main__":\n    main()\n`;
    return files;
  }
  files['schema.py'] = schemaPy(ctx);
  files['storage.py'] = `"""Simple JSON-file storage (data.json in the current folder)."""
import json
import os

FILE = "data.json"


def load():
    if not os.path.exists(FILE):
        return {}
    try:
        with open(FILE, encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError) as exc:
        print(f"Could not read {FILE}: {exc}")
        return {}


def save(data):
    with open(FILE, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
`;
  files['main.py'] = `"""${ctx.title} — command-line application."""
from schema import APP_TITLE, ENTITIES
from storage import load, save
${withWorkflow ? 'from workflow import run_workflow\n' : ''}

def ask_value(field):
    while True:
        suffix = " (y/n)" if field["type"] == "boolean" else ""
        text = input(f'{field["label"]}{suffix}: ').strip()
        if field.get("required") and not text and field["type"] != "boolean":
            print(f'{field["label"]} is required.')
            continue
        if field["type"] == "number" and text:
            try:
                number = float(text)
            except ValueError:
                print("Please enter a number.")
                continue
            return int(number) if number.is_integer() else number
        if field["type"] == "boolean":
            return text.lower() in ("y", "yes")
        return text


def manage(entity):
    while True:
        print(f'\\n== {entity["plural"]} ==')
        print("1) List   2) Add   3) Delete   0) Back")
        choice = input("> ").strip()
        data = load()
        rows = data.get(entity["key"], [])
        if choice == "0":
            return
        if choice == "1":
            if not rows:
                print("(none yet)")
            for row in rows:
                values = " | ".join(f'{f["label"]}: {row.get(f["name"], "")}' for f in entity["fields"])
                print(f'#{row["id"]}  {values}')
        elif choice == "2":
            row = {"id": max([r["id"] for r in rows] or [0]) + 1}
            for field in entity["fields"]:
                row[field["name"]] = ask_value(field)
            data[entity["key"]] = rows + [row]
            save(data)
            print("Saved.")
        elif choice == "3":
            try:
                item_id = int(input("ID to delete: ").strip())
            except ValueError:
                print("Please enter a number.")
                continue
            remaining = [r for r in rows if r["id"] != item_id]
            data[entity["key"]] = remaining
            save(data)
            print("Deleted." if len(remaining) != len(rows) else "Not found.")
        else:
            print("Unknown option.")


def main():
    print(APP_TITLE)
    while True:
        print("\\nMain menu")
        for i, entity in enumerate(ENTITIES, start=1):
            print(f'{i}) {entity["plural"]}')
${withWorkflow ? '        print("w) Run workflow")\n' : ''}        print("0) Exit")
        choice = input("> ").strip().lower()
        if choice in ("0", "q"):
            break
${withWorkflow ? '        if choice == "w":\n            run_workflow()\n            continue\n' : ''}        if choice.isdigit() and 1 <= int(choice) <= len(ENTITIES):
            manage(ENTITIES[int(choice) - 1])
        else:
            print("Unknown option.")


if __name__ == "__main__":
    try:
        main()
    except EOFError:
        print("\\n[input ended]")
`;
  return files;
}

// ------------------------------ Flask ------------------------------

const FLASK_BASE = (title: string) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{% block title %}${esc(title)}{% endblock %}</title>
  <link rel="stylesheet" href="{{ url_for('static', filename='styles.css') }}">
</head>
<body>
<div class="app">
  <header class="topbar">
    <h1><a href="{{ url_for('index') }}">${esc(title)}</a></h1>
    <nav aria-label="Main">
      {% for e in entities %}<a href="{{ url_for('list_items', key=e.key) }}">{{ e.plural }}</a>{% endfor %}
      {% if show_reports %}<a href="{{ url_for('reports') }}">Reports</a>{% endif %}
    </nav>
  </header>
  <main>
    {% with messages = get_flashed_messages(with_categories=true) %}
      {% for category, message in messages %}<p class="flash {{ category }}">{{ message }}</p>{% endfor %}
    {% endwith %}
    {% block content %}{% endblock %}
  </main>
</div>
</body>
</html>
`;

const FLASK_CSS = `:root { --bg:#f7f7f8; --panel:#fff; --text:#18181b; --muted:#6b7280; --border:#e4e4e7; --accent:#4f46e5; --danger:#dc2626; font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; color:var(--text); background:var(--bg); }
* { box-sizing:border-box; } body { margin:0; }
a { color:var(--accent); text-decoration:none; }
.topbar { display:flex; flex-wrap:wrap; gap:12px; justify-content:space-between; align-items:center; padding:12px 20px; background:var(--panel); border-bottom:1px solid var(--border); }
.topbar h1 { font-size:18px; margin:0; } .topbar h1 a { color:var(--text); }
nav { display:flex; flex-wrap:wrap; gap:12px; }
main { max-width:1040px; margin:0 auto; padding:20px; }
.card { background:var(--panel); border:1px solid var(--border); border-radius:10px; padding:16px; margin-bottom:16px; }
.grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(200px,1fr)); gap:12px; }
table { width:100%; border-collapse:collapse; font-size:14px; } th,td { text-align:left; padding:8px; border-bottom:1px solid var(--border); }
.table-wrap { overflow-x:auto; }
form.stack { display:grid; gap:12px; max-width:520px; }
label { display:flex; flex-direction:column; gap:4px; font-size:13px; color:var(--muted); }
input { font:inherit; padding:8px 10px; border:1px solid var(--border); border-radius:8px; }
button, .button { font:inherit; padding:8px 14px; border-radius:8px; border:1px solid var(--accent); background:var(--accent); color:#fff; cursor:pointer; display:inline-block; }
button.danger { background:transparent; color:var(--danger); border-color:var(--danger); }
.inline { display:inline; } .muted { color:var(--muted); }
.flash { padding:10px 12px; border-radius:8px; background:#eef2ff; } .flash.error { background:#fef2f2; color:var(--danger); }
`;

export function flaskFiles(ctx: ScaffoldContext): Files {
  const files: Files = {};
  const env = integrationEnv(ctx.req.integrations);
  files['requirements.txt'] = 'Flask>=3.0,<4\npython-dotenv>=1.0\n';
  files['schema.py'] = schemaPy(ctx);
  if (ctx.workflowPy) files['workflow.py'] = ctx.workflowPy;
  files['app.py'] = `"""${ctx.title} — Flask application with SQLite storage.

Run:  flask --app app run --debug
"""
import os
import sqlite3

from dotenv import load_dotenv
from flask import Flask, abort, flash, g, redirect, render_template, request, url_for

from schema import APP_TITLE, ENTITIES, ENTITY_BY_KEY, FEATURES

load_dotenv()

app = Flask(__name__)
# SECRET_KEY signs session cookies. Set a long random value in production (see .env.example).
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "dev-only-insecure-key")
DATABASE = os.environ.get("DATABASE_PATH", os.path.join(app.root_path, "app.db"))
SHOW_REPORTS = ${ctx.req.reports ? 'True' : 'False'}

SQL_TYPES = {"number": "REAL", "boolean": "INTEGER", "text": "TEXT", "email": "TEXT", "date": "TEXT"}


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DATABASE)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    """Creates tables from schema.py. Table/column names come only from schema.py (safe identifiers)."""
    db = sqlite3.connect(DATABASE)
    for entity in ENTITIES:
        cols = ", ".join(f'"{f["name"]}" {SQL_TYPES[f["type"]]}' for f in entity["fields"])
        db.execute(f'CREATE TABLE IF NOT EXISTS "{entity["key"]}" (id INTEGER PRIMARY KEY AUTOINCREMENT, {cols})')
    db.commit()
    db.close()


init_db()


def entity_or_404(key):
    entity = ENTITY_BY_KEY.get(key)
    if entity is None:
        abort(404)
    return entity


def read_form(entity):
    values, errors = {}, []
    for field in entity["fields"]:
        raw = request.form.get(field["name"], "").strip()
        if field["type"] == "boolean":
            values[field["name"]] = 1 if request.form.get(field["name"]) else 0
            continue
        if field.get("required") and not raw:
            errors.append(f'{field["label"]} is required.')
        if field["type"] == "number" and raw:
            try:
                values[field["name"]] = float(raw)
            except ValueError:
                errors.append(f'{field["label"]} must be a number.')
            continue
        values[field["name"]] = raw
    return values, errors


@app.context_processor
def inject_globals():
    return {"entities": ENTITIES, "app_title": APP_TITLE, "show_reports": SHOW_REPORTS}


@app.route("/")
def index():
    counts = {e["key"]: get_db().execute(f'SELECT COUNT(*) FROM "{e["key"]}"').fetchone()[0] for e in ENTITIES}
    return render_template("index.html", counts=counts, features=FEATURES)


@app.route("/<key>/")
def list_items(key):
    entity = entity_or_404(key)
    rows = get_db().execute(f'SELECT * FROM "{entity["key"]}" ORDER BY id DESC').fetchall()
    return render_template("list.html", entity=entity, rows=rows)


@app.route("/<key>/new", methods=["GET", "POST"])
def create_item(key):
    entity = entity_or_404(key)
    if request.method == "POST":
        values, errors = read_form(entity)
        if not errors:
            names = ", ".join(f'"{n}"' for n in values)
            marks = ", ".join("?" for _ in values)
            get_db().execute(f'INSERT INTO "{entity["key"]}" ({names}) VALUES ({marks})', list(values.values()))
            get_db().commit()
            flash(f'{entity["name"]} added.', "success")
            return redirect(url_for("list_items", key=key))
        for e in errors:
            flash(e, "error")
    return render_template("form.html", entity=entity, row=request.form)


@app.route("/<key>/<int:item_id>/edit", methods=["GET", "POST"])
def edit_item(key, item_id):
    entity = entity_or_404(key)
    row = get_db().execute(f'SELECT * FROM "{entity["key"]}" WHERE id = ?', (item_id,)).fetchone()
    if row is None:
        abort(404)
    if request.method == "POST":
        values, errors = read_form(entity)
        if not errors:
            sets = ", ".join(f'"{n}" = ?' for n in values)
            get_db().execute(f'UPDATE "{entity["key"]}" SET {sets} WHERE id = ?', [*values.values(), item_id])
            get_db().commit()
            flash("Changes saved.", "success")
            return redirect(url_for("list_items", key=key))
        for e in errors:
            flash(e, "error")
        row = request.form
    return render_template("form.html", entity=entity, row=row, item_id=item_id)


@app.route("/<key>/<int:item_id>/delete", methods=["POST"])
def delete_item(key, item_id):
    entity = entity_or_404(key)
    get_db().execute(f'DELETE FROM "{entity["key"]}" WHERE id = ?', (item_id,))
    get_db().commit()
    flash("Deleted.", "success")
    return redirect(url_for("list_items", key=key))


@app.route("/reports")
def reports():
    summary = []
    for entity in ENTITIES:
        table = entity["key"]
        item = {"entity": entity, "count": get_db().execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0], "numbers": []}
        for field in entity["fields"]:
            if field["type"] == "number":
                avg, low, high = get_db().execute(f'SELECT AVG("{field["name"]}"), MIN("{field["name"]}"), MAX("{field["name"]}") FROM "{table}"').fetchone()
                if avg is not None:
                    item["numbers"].append({"label": field["label"], "avg": round(avg, 2), "min": low, "max": high})
        summary.append(item)
    return render_template("reports.html", summary=summary)


if __name__ == "__main__":
    app.run(debug=os.environ.get("FLASK_DEBUG") == "1")
`;
  files['templates/base.html'] = FLASK_BASE(ctx.title);
  files['templates/index.html'] = `{% extends "base.html" %}
{% block content %}
<div class="card">
  <h2>Welcome</h2>
  <p class="muted">${esc(ctx.summary || 'Generated starter application. Review and extend the code to fit your needs.')}</p>
  {% if features %}<ul>{% for f in features %}<li>{{ f }}</li>{% endfor %}</ul>{% endif %}
</div>
<div class="grid">
  {% for e in entities %}
  <a class="card" href="{{ url_for('list_items', key=e.key) }}"><strong>{{ e.plural }}</strong><p class="muted">{{ counts[e.key] }} saved</p></a>
  {% endfor %}
</div>
{% endblock %}
`;
  files['templates/list.html'] = `{% extends "base.html" %}
{% block title %}{{ entity.plural }}{% endblock %}
{% block content %}
<div class="card">
  <p><a class="button" href="{{ url_for('create_item', key=entity.key) }}">Add {{ entity.name|lower }}</a></p>
  <h2>{{ entity.plural }} ({{ rows|length }})</h2>
  {% if rows %}
  <div class="table-wrap"><table>
    <thead><tr>{% for f in entity.fields %}<th>{{ f.label }}</th>{% endfor %}<th>Actions</th></tr></thead>
    <tbody>
    {% for row in rows %}
      <tr>
        {% for f in entity.fields %}<td>{% if f.type == 'boolean' %}{{ 'Yes' if row[f.name] else 'No' }}{% else %}{{ row[f.name] if row[f.name] is not none else '' }}{% endif %}</td>{% endfor %}
        <td>
          <a href="{{ url_for('edit_item', key=entity.key, item_id=row['id']) }}">Edit</a>
          <form class="inline" method="post" action="{{ url_for('delete_item', key=entity.key, item_id=row['id']) }}" onsubmit="return this.dataset.armed === '1'">
            <button class="danger" type="submit" onclick="if (this.form.dataset.armed === '1') { return true; } this.form.dataset.armed = '1'; this.textContent = 'Sure?'; const b = this; setTimeout(() => { delete b.form.dataset.armed; b.textContent = 'Delete'; }, 2500); return false;">Delete</button>
          </form>
        </td>
      </tr>
    {% endfor %}
    </tbody>
  </table></div>
  {% else %}<p class="muted">Nothing here yet.</p>{% endif %}
</div>
{% endblock %}
`;
  files['templates/form.html'] = `{% extends "base.html" %}
{% block content %}
<div class="card">
  <h2>{{ 'Edit' if item_id else 'Add' }} {{ entity.name|lower }}</h2>
  <form class="stack" method="post">
    {% for f in entity.fields %}
      {% if f.type == 'boolean' %}
        <label><span><input type="checkbox" name="{{ f.name }}" value="1" {% if row and row[f.name] %}checked{% endif %}> {{ f.label }}</span></label>
      {% else %}
        <label>{{ f.label }}{% if f.required %} *{% endif %}
          <input name="{{ f.name }}" type="{{ 'number' if f.type == 'number' else 'date' if f.type == 'date' else 'email' if f.type == 'email' else 'text' }}" step="any" value="{{ row[f.name] if row and row[f.name] is not none else '' }}">
        </label>
      {% endif %}
    {% endfor %}
    <p><button type="submit">Save</button> <a href="{{ url_for('list_items', key=entity.key) }}">Cancel</a></p>
  </form>
</div>
{% endblock %}
`;
  files['templates/reports.html'] = `{% extends "base.html" %}
{% block content %}
<div class="card"><h2>Reports</h2></div>
<div class="grid">
{% for item in summary %}
  <div class="card">
    <h2>{{ item.entity.plural }}</h2>
    <p><strong>{{ item.count }}</strong> records</p>
    {% for n in item.numbers %}<p class="muted">{{ n.label }}: avg {{ n.avg }} · min {{ n.min }} · max {{ n.max }}</p>{% endfor %}
  </div>
{% endfor %}
</div>
{% endblock %}
`;
  files['static/styles.css'] = FLASK_CSS;
  files['.env.example'] = `# Copy to .env and fill in. Never commit .env.\nSECRET_KEY=change-me-to-a-long-random-string\nFLASK_DEBUG=1\n${env.map((e) => `# ${e.description}${e.public ? '' : ' (PRIVATE — server only)'}\n${e.name}=`).join('\n')}\n`;
  return files;
}

// ------------------------------ Django ------------------------------

function djangoField(f: { name: string; type: string; required?: boolean }) {
  const blank = f.required ? '' : 'blank=True';
  switch (f.type) {
    case 'number': return `models.FloatField(${f.required ? '' : 'null=True, blank=True'})`;
    case 'date': return `models.DateField(${f.required ? '' : 'null=True, blank=True'})`;
    case 'email': return `models.EmailField(max_length=254${blank ? ', ' + blank : ''})`;
    case 'boolean': return 'models.BooleanField(default=False)';
    default: return `models.CharField(max_length=200${blank ? ', ' + blank : ''})`;
  }
}

export function djangoFiles(ctx: ScaffoldContext): Files {
  const files: Files = {};
  const env = integrationEnv(ctx.req.integrations);
  files['requirements.txt'] = 'Django>=5.0,<6\npython-dotenv>=1.0\n';
  if (ctx.workflowPy) files['workflow.py'] = ctx.workflowPy;
  files['manage.py'] = `#!/usr/bin/env python
"""Django's command-line utility."""
import os
import sys


def main():
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    from django.core.management import execute_from_command_line

    execute_from_command_line(sys.argv)


if __name__ == "__main__":
    main()
`;
  files['config/__init__.py'] = '';
  files['config/settings.py'] = `"""Settings for ${ctx.title}. Secrets come from environment variables (.env)."""
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-only-insecure-key")
DEBUG = os.environ.get("DJANGO_DEBUG", "1") == "1"
ALLOWED_HOSTS = [h for h in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if h]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "core",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
                "core.views.globals_context",
            ],
        },
    },
]
WSGI_APPLICATION = "config.wsgi.application"
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": BASE_DIR / "db.sqlite3"}}
LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
`;
  files['config/urls.py'] = `from django.contrib import admin\nfrom django.urls import include, path\n\nurlpatterns = [\n    path("admin/", admin.site.urls),\n    path("", include("core.urls")),\n]\n`;
  files['config/wsgi.py'] = `import os\n\nfrom django.core.wsgi import get_wsgi_application\n\nos.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")\napplication = get_wsgi_application()\n`;
  files['core/__init__.py'] = '';
  files['core/migrations/__init__.py'] = '';
  files['core/apps.py'] = `from django.apps import AppConfig\n\n\nclass CoreConfig(AppConfig):\n    default_auto_field = "django.db.models.BigAutoField"\n    name = "core"\n`;
  const models = ctx.entities.map((e) => {
    const first = e.fields[0]?.name ?? 'id';
    return `class ${e.name}(models.Model):\n${e.fields.map((f) => `    ${f.name} = ${djangoField(f)}`).join('\n')}\n\n    class Meta:\n        verbose_name = ${JSON.stringify(e.name)}\n        verbose_name_plural = ${JSON.stringify(e.plural)}\n\n    def __str__(self):\n        return str(self.${first})\n`;
  });
  files['core/models.py'] = `from django.db import models\n\n\n${models.join('\n\n') || '# Add your models here.\n'}`;
  files['core/admin.py'] = `from django.contrib import admin\n\n${ctx.entities.length ? `from .models import ${ctx.entities.map((e) => e.name).join(', ')}\n\n${ctx.entities.map((e) => `admin.site.register(${e.name})`).join('\n')}\n` : ''}`;
  const reg = ctx.entities.map((e) => `    ${JSON.stringify(e.key)}: ${e.name},`).join('\n');
  files['core/views.py'] = `from django.contrib import messages
from django.db.models import Avg, Max, Min
from django.forms import modelform_factory
from django.http import Http404
from django.shortcuts import render
from django.urls import reverse
from django.views import generic

${ctx.entities.length ? `from .models import ${ctx.entities.map((e) => e.name).join(', ')}\n` : ''}
APP_TITLE = ${JSON.stringify(ctx.title)}
FEATURES = ${pyRepr(ctx.req.features)}
SHOW_REPORTS = ${ctx.req.reports ? 'True' : 'False'}
REGISTRY = {
${reg}
}


def entity_meta(key, model):
    return {"key": key, "name": model._meta.verbose_name.title(), "plural": model._meta.verbose_name_plural.title()}


def globals_context(_request):
    return {"app_title": APP_TITLE, "entities": [entity_meta(k, m) for k, m in REGISTRY.items()], "show_reports": SHOW_REPORTS}


class EntityMixin:
    """Resolves the model from the URL's <key> so one set of views serves every entity."""

    def dispatch(self, request, *args, **kwargs):
        self.model = REGISTRY.get(kwargs["key"])
        if self.model is None:
            raise Http404("Unknown section")
        self.fields_meta = [f for f in self.model._meta.fields if f.name != "id"]
        return super().dispatch(request, *args, **kwargs)

    def get_context_data(self, **kwargs):
        ctx = super().get_context_data(**kwargs)
        ctx["entity"] = entity_meta(self.kwargs["key"], self.model)
        ctx["field_labels"] = [f.verbose_name.capitalize() for f in self.fields_meta]
        return ctx

    def get_success_url(self):
        return reverse("list", kwargs={"key": self.kwargs["key"]})


class EntityList(EntityMixin, generic.ListView):
    template_name = "core/list.html"
    paginate_by = 50

    def get_queryset(self):
        return self.model.objects.order_by("-id")

    def get_context_data(self, **kwargs):
        ctx = super().get_context_data(**kwargs)
        ctx["rows"] = [{"pk": o.pk, "values": [getattr(o, f.name) for f in self.fields_meta]} for o in ctx["object_list"]]
        return ctx


class EntityCreate(EntityMixin, generic.CreateView):
    template_name = "core/form.html"

    def get_form_class(self):
        return modelform_factory(self.model, fields="__all__")

    def form_valid(self, form):
        messages.success(self.request, "Saved.")
        return super().form_valid(form)


class EntityUpdate(EntityCreate, generic.UpdateView):
    pass


class EntityDelete(EntityMixin, generic.DeleteView):
    template_name = "core/confirm_delete.html"


def index(request):
    counts = [{**entity_meta(k, m), "count": m.objects.count()} for k, m in REGISTRY.items()]
    return render(request, "core/index.html", {"counts": counts, "features": FEATURES})


def reports(request):
    summary = []
    for key, model in REGISTRY.items():
        item = {"entity": entity_meta(key, model), "count": model.objects.count(), "numbers": []}
        for f in model._meta.fields:
            if f.get_internal_type() == "FloatField":
                agg = model.objects.aggregate(avg=Avg(f.name), low=Min(f.name), high=Max(f.name))
                if agg["avg"] is not None:
                    item["numbers"].append({"label": f.verbose_name.capitalize(), "avg": round(agg["avg"], 2), "min": agg["low"], "max": agg["high"]})
        summary.append(item)
    return render(request, "core/reports.html", {"summary": summary})
`;
  files['core/urls.py'] = `from django.urls import path\n\nfrom . import views\n\nurlpatterns = [\n    path("", views.index, name="index"),\n    path("reports/", views.reports, name="reports"),\n    path("<slug:key>/", views.EntityList.as_view(), name="list"),\n    path("<slug:key>/new/", views.EntityCreate.as_view(), name="create"),\n    path("<slug:key>/<int:pk>/edit/", views.EntityUpdate.as_view(), name="update"),\n    path("<slug:key>/<int:pk>/delete/", views.EntityDelete.as_view(), name="delete"),\n]\n`;
  const T = 'core/templates/core/';
  files[T + 'base.html'] = `{% load static %}<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{% block title %}{{ app_title }}{% endblock %}</title>
  <link rel="stylesheet" href="{% static 'core/styles.css' %}">
</head>
<body>
<header class="topbar">
  <h1><a href="{% url 'index' %}">{{ app_title }}</a></h1>
  <nav aria-label="Main">
    {% for e in entities %}<a href="{% url 'list' e.key %}">{{ e.plural }}</a>{% endfor %}
    {% if show_reports %}<a href="{% url 'reports' %}">Reports</a>{% endif %}
    <a href="/admin/">Admin</a>
  </nav>
</header>
<main>
  {% for message in messages %}<p class="flash">{{ message }}</p>{% endfor %}
  {% block content %}{% endblock %}
</main>
</body>
</html>
`;
  files[T + 'index.html'] = `{% extends "core/base.html" %}
{% block content %}
<div class="card">
  <h2>Welcome</h2>
  <p class="muted">${esc(ctx.summary || 'Generated starter application. Review and extend the code to fit your needs.')}</p>
  {% if features %}<ul>{% for f in features %}<li>{{ f }}</li>{% endfor %}</ul>{% endif %}
</div>
<div class="grid">
  {% for e in counts %}<a class="card" href="{% url 'list' e.key %}"><strong>{{ e.plural }}</strong><p class="muted">{{ e.count }} saved</p></a>{% endfor %}
</div>
{% endblock %}
`;
  files[T + 'list.html'] = `{% extends "core/base.html" %}
{% block content %}
<div class="card">
  <p><a class="button" href="{% url 'create' entity.key %}">Add {{ entity.name|lower }}</a></p>
  <h2>{{ entity.plural }}</h2>
  {% if rows %}
  <div class="table-wrap"><table>
    <thead><tr>{% for label in field_labels %}<th>{{ label }}</th>{% endfor %}<th>Actions</th></tr></thead>
    <tbody>
    {% for row in rows %}
      <tr>{% for v in row.values %}<td>{{ v|default_if_none:"" }}</td>{% endfor %}
        <td><a href="{% url 'update' entity.key row.pk %}">Edit</a> · <a href="{% url 'delete' entity.key row.pk %}">Delete</a></td></tr>
    {% endfor %}
    </tbody>
  </table></div>
  {% else %}<p class="muted">Nothing here yet.</p>{% endif %}
</div>
{% endblock %}
`;
  files[T + 'form.html'] = `{% extends "core/base.html" %}
{% block content %}
<div class="card">
  <h2>{% if object %}Edit{% else %}Add{% endif %} {{ entity.name|lower }}</h2>
  <form method="post" class="stack">
    {% csrf_token %}
    {{ form.as_div }}
    <p><button type="submit">Save</button> <a href="{% url 'list' entity.key %}">Cancel</a></p>
  </form>
</div>
{% endblock %}
`;
  files[T + 'confirm_delete.html'] = `{% extends "core/base.html" %}
{% block content %}
<div class="card">
  <h2>Delete “{{ object }}”?</h2>
  <form method="post">{% csrf_token %}<button class="danger" type="submit">Yes, delete</button> <a href="{% url 'list' entity.key %}">Cancel</a></form>
</div>
{% endblock %}
`;
  files[T + 'reports.html'] = `{% extends "core/base.html" %}
{% block content %}
<div class="card"><h2>Reports</h2></div>
<div class="grid">
{% for item in summary %}
  <div class="card"><h2>{{ item.entity.plural }}</h2><p><strong>{{ item.count }}</strong> records</p>
  {% for n in item.numbers %}<p class="muted">{{ n.label }}: avg {{ n.avg }} · min {{ n.min }} · max {{ n.max }}</p>{% endfor %}</div>
{% endfor %}
</div>
{% endblock %}
`;
  files['core/static/core/styles.css'] = FLASK_CSS.replace('form.stack {', 'form.stack, form.stack div {');
  files['.env.example'] = `# Copy to .env and fill in. Never commit .env.\nDJANGO_SECRET_KEY=change-me-to-a-long-random-string\nDJANGO_DEBUG=1\nDJANGO_ALLOWED_HOSTS=localhost,127.0.0.1\n${env.map((e) => `# ${e.description}${e.public ? '' : ' (PRIVATE — server only)'}\n${e.name}=`).join('\n')}\n`;
  return files;
}
