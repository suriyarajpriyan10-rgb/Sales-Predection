import JSZip from 'jszip';
import { ForecastPoint, PreprocessingReport, SalesRecord, TrainingBundle } from './types';

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function recordsToCsv(records: SalesRecord[]): string {
  const header = 'Date,Product,Category,Region,Quantity,Unit Price,Sales';
  const rows = records.map((r) =>
    [
      escapeCsvCell(r.date),
      escapeCsvCell(r.product),
      escapeCsvCell(r.category),
      escapeCsvCell(r.region),
      r.quantity,
      r.unitPrice.toFixed(2),
      r.sales.toFixed(2),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export function forecastToCsv(forecast: ForecastPoint[], modelName: string, scopeLabel: string): string {
  const header = 'Step,Date,Scope,Model,Predicted Sales,Lower 80% (Est.),Upper 80% (Est.),Lower 95% (Est.),Upper 95% (Est.)';
  const rows = forecast.map((f) =>
    [
      f.step,
      escapeCsvCell(f.date),
      escapeCsvCell(scopeLabel),
      escapeCsvCell(modelName),
      f.predicted.toFixed(2),
      f.lower80.toFixed(2),
      f.upper80.toFixed(2),
      f.lower95.toFixed(2),
      f.upper95.toFixed(2),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export function modelComparisonToCsv(bundle: TrainingBundle): string {
  const header = 'Model,Family,MAE,MSE,RMSE,MAPE (%),MAPE Excluded Zero Count,R2,Residual Std,Train Time (ms),Best Model';
  const rows = bundle.models.map((m) =>
    [
      escapeCsvCell(m.name),
      escapeCsvCell(m.family),
      m.metrics.mae.toFixed(2),
      m.metrics.mse.toFixed(2),
      m.metrics.rmse.toFixed(2),
      m.metrics.mape !== null ? m.metrics.mape.toFixed(2) : 'N/A',
      m.metrics.mapeExcludedZeroCount,
      m.metrics.r2.toFixed(4),
      m.residualStd.toFixed(2),
      m.trainingTimeMs.toFixed(1),
      m.id === bundle.bestModelId ? 'Yes' : 'No',
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export function downloadTextFile(content: string, filename: string, mime = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const REQUIREMENTS_TXT = `pandas>=2.1.0
numpy>=1.26.0
scikit-learn>=1.4.0
statsmodels>=0.14.1
matplotlib>=3.8.0
seaborn>=0.13.0
plotly>=5.20.0
streamlit>=1.33.0
joblib>=1.3.0
`;

const README_MD = `# AI Sales Prediction System

**Internship Task ID:** AI-DS-005  
**Student:** Suriya Priyan (DAS017656)  
**Organization:** Data Alcott Systems (www.dataalcott.com)  
**Domain:** Data Science & Analytics — Time Series Forecasting

## Quick Start (VS Code / Terminal)

\`\`\`bash
python -m venv venv
# Windows: venv\\Scripts\\activate
# macOS/Linux: source venv/bin/activate

pip install -r requirements.txt
streamlit run app.py
\`\`\`

## Project Structure

\`\`\`
AI_Sales_Prediction_System/
├── app.py
├── requirements.txt
├── README.md
├── data/sales_data.csv
├── models/best_model.pkl (created when training via app.py)
├── src/
│   ├── data_preprocessing.py
│   ├── exploratory_analysis.py
│   ├── feature_engineering.py
│   ├── model_training.py
│   ├── forecasting.py
│   └── evaluation.py
└── outputs/
    ├── forecast_results.csv
    └── model_comparison.csv
\`\`\`

## Notes on Methodology
- **Chronological Split:** Train/test splitting strictly preserves time order to prevent data leakage.
- **Causal Features:** Lags and rolling averages are shifted backward (\`.shift(1)\`) before computing windows.
- **Zero-Safe MAPE:** Rows with \`actual == 0\` are excluded from the MAPE denominator and reported explicitly.
- **Uncertainty Intervals:** Forecast bands represent heuristic residual-based uncertainty estimates scaled by horizon, not statistically validated parametric confidence intervals.
`;

const PY_PREPROCESSING = `import pandas as pd
import numpy as np

def load_and_clean_sales(csv_path_or_buffer):
    """Loads raw retail sales CSV, parses dates, deduplicates, and imputes missing values."""
    df = pd.read_csv(csv_path_or_buffer)
    df.columns = [c.strip() for c in df.columns]

    raw_rows = len(df)
    df["Date"] = pd.to_datetime(df["Date"], errors="coerce")
    df = df.dropna(subset=["Date"])

    for col in ["Quantity", "Unit Price", "Sales"]:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")

    missing_before = int(df.isna().sum().sum())

    if {"Quantity", "Unit Price", "Sales"}.issubset(df.columns):
        mask_sales = df["Sales"].isna() & df["Quantity"].notna() & df["Unit Price"].notna()
        df.loc[mask_sales, "Sales"] = df.loc[mask_sales, "Quantity"] * df.loc[mask_sales, "Unit Price"]

        mask_price = df["Unit Price"].isna() & df["Sales"].notna() & (df["Quantity"] > 0)
        df.loc[mask_price, "Unit Price"] = df.loc[mask_price, "Sales"] / df.loc[mask_price, "Quantity"]

    for col in ["Quantity", "Unit Price", "Sales"]:
        if col in df.columns and df[col].isna().any():
            df[col] = df[col].fillna(df[col].median())

    for col in ["Product", "Category", "Region"]:
        if col in df.columns:
            df[col] = df[col].fillna("Unknown").astype(str).str.strip()

    dupes_removed = int(df.duplicated().sum())
    df = df.drop_duplicates().sort_values("Date").reset_index(drop=True)

    summary = {
        "raw_rows": raw_rows,
        "clean_rows": len(df),
        "duplicates_removed": dupes_removed,
        "missing_resolved": missing_before - int(df.isna().sum().sum()),
    }
    return df, summary


def aggregate_series(df, freq="D", product=None, region=None):
    filtered = df.copy()
    if product and product != "ALL":
        filtered = filtered[filtered["Product"] == product]
    if region and region != "ALL":
        filtered = filtered[filtered["Region"] == region]

    grouped = (
        filtered.set_index("Date")["Sales"]
        .resample(freq)
        .sum()
        .reset_index()
        .sort_values("Date")
    )
    return grouped
`;

const PY_EDA = `import pandas as pd
import numpy as np
from statsmodels.tsa.seasonal import seasonal_decompose

def compute_kpis(series_df):
    return {
        "total_sales": float(series_df["Sales"].sum()),
        "avg_sales": float(series_df["Sales"].mean()),
        "max_sales": float(series_df["Sales"].max()),
        "min_sales": float(series_df["Sales"].min()),
    }

def run_decomposition(series_df, period=7, model="additive"):
    s = series_df.set_index("Date")["Sales"].asfreq("D" if period == 7 else "MS").interpolate()
    result = seasonal_decompose(s, model=model, period=period, extrapolate_trend="freq")
    out = pd.DataFrame({
        "Date": s.index,
        "Observed": result.observed.values,
        "Trend": result.trend.values,
        "Seasonal": result.seasonal.values,
        "Residual": result.resid.values,
    })
    std = out["Residual"].std() or 1.0
    out["Z_Score"] = (out["Residual"] - out["Residual"].mean()) / std
    out["Is_Anomaly"] = out["Z_Score"].abs() >= 2.4
    return out
`;

const PY_FEATURES = `import numpy as np
import pandas as pd

def build_features(series_df, freq="D"):
    """Builds strictly causal calendar, cyclical, lag, and rolling features."""
    df = series_df.copy().sort_values("Date").reset_index(drop=True)
    df["year"] = df["Date"].dt.year
    df["month"] = df["Date"].dt.month
    df["quarter"] = df["Date"].dt.quarter
    df["sin_month"] = np.sin(2 * np.pi * df["month"] / 12)
    df["cos_month"] = np.cos(2 * np.pi * df["month"] / 12)

    if freq == "D":
        df["day"] = df["Date"].dt.day
        df["day_of_week"] = df["Date"].dt.dayofweek
        df["is_weekend"] = (df["day_of_week"] >= 5).astype(int)
        df["lag_1"] = df["Sales"].shift(1)
        df["lag_7"] = df["Sales"].shift(7)
        df["rolling_mean_7"] = df["Sales"].shift(1).rolling(7).mean()
        df["rolling_mean_28"] = df["Sales"].shift(1).rolling(28).mean()
    else:
        df["lag_1"] = df["Sales"].shift(1)
        df["lag_3"] = df["Sales"].shift(3)
        df["rolling_mean_3"] = df["Sales"].shift(1).rolling(3).mean()
        df["rolling_mean_6"] = df["Sales"].shift(1).rolling(6).mean()

    df["prev_month_sales"] = df["Sales"].shift(1).rolling(28 if freq == "D" else 1).mean()
    df = df.dropna().reset_index(drop=True)
    feature_cols = [c for c in df.columns if c not in ("Date", "Sales")]
    return df, feature_cols
`;

const PY_EVALUATION = `import numpy as np
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

def evaluate_predictions(y_true, y_pred):
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    mae = float(mean_absolute_error(y_true, y_pred))
    mse = float(mean_squared_error(y_true, y_pred))
    rmse = float(np.sqrt(mse))
    r2 = float(r2_score(y_true, y_pred))

    nonzero = np.abs(y_true) > 1e-9
    excluded = int((~nonzero).sum())
    mape = float(np.mean(np.abs((y_true[nonzero] - y_pred[nonzero]) / y_true[nonzero])) * 100) if nonzero.any() else None

    return {
        "MAE": round(mae, 2),
        "MSE": round(mse, 2),
        "RMSE": round(rmse, 2),
        "MAPE (%)": round(mape, 2) if mape is not None else None,
        "Zero_Actuals_Excluded": excluded,
        "R2": round(r2, 4),
    }
`;

const PY_TRAINING = `import joblib
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from sklearn.tree import DecisionTreeRegressor
from sklearn.ensemble import RandomForestRegressor, GradientBoostingRegressor
from src.evaluation import evaluate_predictions

def train_and_compare(feat_df, feature_cols, split_ratio=0.8):
    split_idx = int(len(feat_df) * split_ratio)
    train_df = feat_df.iloc[:split_idx]
    test_df = feat_df.iloc[split_idx:]

    X_train, y_train = train_df[feature_cols], train_df["Sales"].values
    X_test, y_test = test_df[feature_cols], test_df["Sales"].values

    models = {
        "Linear Regression": Pipeline([("scaler", StandardScaler()), ("model", Ridge(alpha=0.2))]),
        "Decision Tree": DecisionTreeRegressor(max_depth=6, min_samples_leaf=5, random_state=42),
        "Random Forest": RandomForestRegressor(n_estimators=120, max_depth=10, random_state=42),
        "Gradient Boosting": GradientBoostingRegressor(n_estimators=100, learning_rate=0.08, max_depth=3, random_state=42),
    }

    rows = []
    fitted = {}
    for name, model in models.items():
        model.fit(X_train, y_train)
        preds = model.predict(X_test).clip(min=0)
        metrics = evaluate_predictions(y_test, preds)
        metrics["Model"] = name
        rows.append(metrics)
        fitted[name] = model

    comp_df = pd.DataFrame(rows).sort_values("RMSE").reset_index(drop=True)
    best_name = comp_df.loc[0, "Model"]
    joblib.dump(fitted[best_name], "models/best_model.pkl")
    comp_df.to_csv("outputs/model_comparison.csv", index=False)
    return fitted, comp_df, best_name, test_df
`;

const PY_FORECASTING = `import numpy as np
import pandas as pd

def forecast_future(series_df, model, feature_cols, horizon=30, freq="D", residual_std=0.0):
    history = list(series_df["Sales"].astype(float).values)
    last_date = series_df["Date"].iloc[-1]
    sigma = max(residual_std, float(np.mean(history)) * 0.04)

    rows = []
    for step in range(1, horizon + 1):
        dt = last_date + (pd.Timedelta(days=step) if freq == "D" else pd.DateOffset(months=step))
        feat = {
            "year": dt.year,
            "month": dt.month,
            "quarter": (dt.month - 1) // 3 + 1,
            "sin_month": np.sin(2 * np.pi * dt.month / 12),
            "cos_month": np.cos(2 * np.pi * dt.month / 12),
            "lag_1": history[-1],
            "prev_month_sales": np.mean(history[-28:] if freq == "D" else history[-1:]),
        }
        if freq == "D":
            feat["day"] = dt.day
            feat["day_of_week"] = dt.dayofweek
            feat["is_weekend"] = int(dt.dayofweek >= 5)
            feat["lag_7"] = history[-7] if len(history) >= 7 else history[-1]
            feat["rolling_mean_7"] = np.mean(history[-7:])
            feat["rolling_mean_28"] = np.mean(history[-28:])
        else:
            feat["lag_3"] = history[-3] if len(history) >= 3 else history[-1]
            feat["rolling_mean_3"] = np.mean(history[-3:])
            feat["rolling_mean_6"] = np.mean(history[-6:])

        X_next = pd.DataFrame([feat])[feature_cols]
        pred = max(0.0, float(model.predict(X_next)[0]))
        spread = np.sqrt(1 + (0.035 if freq == "D" else 0.12) * (step - 1))
        rows.append({
            "Step": step,
            "Date": dt.strftime("%Y-%m-%d"),
            "Predicted": round(pred, 2),
            "Lower_95_Est": round(max(0.0, pred - 1.96 * sigma * spread), 2),
            "Upper_95_Est": round(pred + 1.96 * sigma * spread, 2),
        })
        history.append(pred)

    out_df = pd.DataFrame(rows)
    out_df.to_csv("outputs/forecast_results.csv", index=False)
    return out_df
`;

const PY_APP = `import streamlit as st
import pandas as pd
import plotly.express as px
from src.data_preprocessing import load_and_clean_sales, aggregate_series
from src.exploratory_analysis import compute_kpis, run_decomposition
from src.feature_engineering import build_features
from src.model_training import train_and_compare
from src.forecasting import forecast_future

st.set_page_config(page_title="AI Sales Prediction System", layout="wide")
st.title("AI Sales Prediction System — Data Alcott Systems")
st.caption("Task ID: AI-DS-005 · Suriya Priyan (DAS017656)")

uploaded = st.sidebar.file_uploader("Upload Sales CSV", type=["csv"])
df, audit = load_and_clean_sales(uploaded if uploaded else "data/sales_data.csv")

freq_label = st.sidebar.radio("Aggregation", ["Daily", "Monthly"])
freq = "D" if freq_label == "Daily" else "MS"
horizon = st.sidebar.slider("Forecast Horizon", 7, 90 if freq == "D" else 24, 30 if freq == "D" else 12)
split_ratio = st.sidebar.slider("Chronological Train Split", 0.70, 0.90, 0.80, 0.05)

page = st.sidebar.selectbox("Navigation", [
    "Home Dashboard",
    "Dataset Overview",
    "Trend & Seasonality",
    "Model Comparison",
    "Sales Forecasting",
])

series_df = aggregate_series(df, freq=freq)

if page == "Home Dashboard":
    kpis = compute_kpis(series_df)
    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Total Sales", f"\${kpis['total_sales']:,.0f}")
    c2.metric("Average Sales", f"\${kpis['avg_sales']:,.0f}")
    c3.metric("Peak Period", f"\${kpis['max_sales']:,.0f}")
    c4.metric("Clean Records", f"{audit['clean_rows']:,}")
    st.plotly_chart(px.line(series_df, x="Date", y="Sales", title="Historical Sales"), use_container_width=True)

elif page == "Dataset Overview":
    st.json(audit)
    st.dataframe(df.head(50), use_container_width=True)

elif page == "Trend & Seasonality":
    decomp = run_decomposition(series_df, period=7 if freq == "D" else 12)
    st.plotly_chart(px.line(decomp, x="Date", y=["Observed", "Trend"], title="Observed vs Trend"), use_container_width=True)
    st.plotly_chart(px.line(decomp, x="Date", y="Seasonal", title="Seasonal Component"), use_container_width=True)
    st.dataframe(decomp[decomp["Is_Anomaly"]], use_container_width=True)

else:
    feat_df, feat_cols = build_features(series_df, freq=freq)
    fitted, comp_df, best_name, _ = train_and_compare(feat_df, feat_cols, split_ratio=split_ratio)
    if page == "Model Comparison":
        st.success(f"Best model by RMSE: {best_name}")
        st.dataframe(comp_df, use_container_width=True)
    else:
        chosen = st.selectbox("Select Model", list(fitted.keys()), index=list(fitted.keys()).index(best_name))
        res_std = float(comp_df.loc[comp_df["Model"] == chosen, "RMSE"].iloc[0])
        fc_df = forecast_future(series_df, fitted[chosen], feat_cols, horizon=horizon, freq=freq, residual_std=res_std)
        st.plotly_chart(px.line(fc_df, x="Date", y=["Predicted", "Lower_95_Est", "Upper_95_Est"], title="Future Forecast (Estimated Residual Uncertainty Band)"), use_container_width=True)
        st.download_button("Download Forecast CSV", fc_df.to_csv(index=False), "forecast_results.csv", "text/csv")
`;

export async function downloadPythonProjectZip(
  records: SalesRecord[],
  bundle: TrainingBundle,
  forecast: ForecastPoint[],
  selectedModelName: string,
  _report: PreprocessingReport
) {
  const zip = new JSZip();
  const root = zip.folder('AI_Sales_Prediction_System')!;

  root.file('app.py', PY_APP);
  root.file('requirements.txt', REQUIREMENTS_TXT);
  root.file('README.md', README_MD);

  root.folder('data')!.file('sales_data.csv', recordsToCsv(records));
  root.folder('outputs')!.file('forecast_results.csv', forecastToCsv(forecast, selectedModelName, bundle.scopeLabel));
  root.folder('outputs')!.file('model_comparison.csv', modelComparisonToCsv(bundle));
  root.folder('models')!.file('README.txt', 'Run `streamlit run app.py` to generate and save models/best_model.pkl locally.');

  const src = root.folder('src')!;
  src.file('__init__.py', '');
  src.file('data_preprocessing.py', PY_PREPROCESSING);
  src.file('exploratory_analysis.py', PY_EDA);
  src.file('feature_engineering.py', PY_FEATURES);
  src.file('evaluation.py', PY_EVALUATION);
  src.file('model_training.py', PY_TRAINING);
  src.file('forecasting.py', PY_FORECASTING);

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'AI_Sales_Prediction_System_AI-DS-005.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
