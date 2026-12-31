FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -u 10001 -m agent && mkdir /state && chown agent /state
COPY requirements-vector.txt .
RUN pip install --no-cache-dir -r requirements-vector.txt
COPY service.py vector_search.py agent_planner.py prepare_embedding_model.py .
ENV AGENT_STATE=/state
USER agent
CMD ["uvicorn","service:app","--host","0.0.0.0","--port","18737"]

