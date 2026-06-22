# IdentityGuard IAM Cloud Platform

## 1. PROJECT OVERVIEW
IdentityGuard IAM Cloud is a comprehensive identity and access management platform designed for enterprise cloud infrastructure management. It provides centralized control over user identities, role-based access control, virtual machine deployment, container orchestration, and complete cloud infrastructure monitoring and observability.

## 2. PROBLEM STATEMENT
Organizations managing multi-cloud environments face significant challenges in:
- Centralized identity and access management across distributed resources
- Monitoring cloud infrastructure and application performance
- Automating routine administrative tasks
- Ensuring security compliance and audit readiness
- Managing costs across multiple cloud services
- Maintaining operational visibility and control

Develop a comprehensive cloud platform capable of supporting enterprise-scale IAM operations while aligning with modern cloud deployment practices, security standards, and performance benchmarks.

## 3. OBJECTIVES
- Develop a centralized IAM management platform
- Implement cloud infrastructure using modern web technologies
- Demonstrate Docker and containerization concepts
- Implement monitoring and alerting capabilities
- Implement cloud networking and security controls
- Provide backup and disaster recovery mechanisms
- Demonstrate automation using shell scripts and APIs
- Provide operational dashboards and reporting
- Implement role-based access control (RBAC)
- Support multi-service cloud management

## 4. SYSTEM ARCHITECTURE
### Architecture Overview
The IdentityGuard platform follows a multi-layer architecture consisting of:
- User Layer
- Application Layer
- API Layer
- Database Layer
- Monitoring Layer
- Security Layer
- Automation Layer

### Architecture Diagram
```mermaid
graph TB
    subgraph "User Layer"
        A[Admin User]
        B[Manager User]
        C[Operational Staff]
    end
    
    subgraph "Application Layer"
        D[Executive Dashboard]
        E[Linux Admin Module]
        F[VM Deployment]
        G[Docker Containers]
        H[Monitoring Module]
        I[RBAC Module]
    end
    
    subgraph "API Layer"
        J[Express REST API]
        K[Authentication Service]
    end
    
    subgraph "Database Layer"
        L[(SQLite DB)]
    end
    
    subgraph "Monitoring & Security Layer"
        M[Metrics Collection]
        N[Alert System]
        O[Activity Logging]
    end
    
    A -->|Login| D
    B -->|Login| D
    C -->|Login| D
    
    D -->|Requests| J
    E -->|Requests| J
    F -->|Requests| J
    G -->|Requests| J
    H -->|Requests| J
    I -->|Requests| J
    
    J -->|Auth Check| K
    K -->|Validate| L
    J -->|Read/Write| L
    
    L -->|Feed| M
    M -->|Trigger| N
    N -->|Log| O
    O -->|Store| L
```

## 5. CLOUD INFRASTRUCTURE IMPLEMENTATION
### 5.1 Application Hosting
The platform is hosted on a Node.js Express server.
Features:
- Express.js Framework
- RESTful API Design
- Static File Serving
- CORS Support
- JWT Authentication

### 5.2 SSH Terminal Access
An integrated SSH terminal emulator provides secure administrative access to simulated Linux environments.
Features:
- Command History
- Command Execution
- Real-time Output

### 5.3 Docker Deployment
The platform includes Docker container management capabilities.
Containers:
- Application Containers
- Database Containers
- Service Containers

## 6. CLOUD NETWORKING
### VPC & Security Group Management
IdentityGuard implements security group management similar to AWS VPC.
Features:
- Security Group Rules
- Inbound/Outbound Rules
- Port Range Configuration
- Source/Destination Filtering

### Security Groups
Inbound Rules (Configurable):
- SSH (22)
- HTTP (80)
- HTTPS (443)
- Custom TCP (3000)
- Application-specific ports

## 7. DATABASE IMPLEMENTATION
### SQLite Database
A SQLite database is deployed using better-sqlite3 for data persistence.

### Database ER Diagram
```mermaid
erDiagram
    USERS ||--o{ ACTIVITY_LOG : "generates"
    USERS ||--o{ ALERTS : "manages"
    ROLES ||--o{ USERS : "assigned to"
    
    USERS {
        int id PK
        string username
        string email
        string password_hash
        int role_id FK
        string full_name
        string department
        string status
        datetime last_login
        datetime created_at
    }
    
    ROLES {
        int id PK
        string name
        string label
        text permissions
    }
    
    VMS {
        int id PK
        string instance_id
        string name
        string type
        string state
        string public_ip
        string private_ip
        string web_service
        string az
        string region
        datetime created_at
    }
    
    CONTAINERS {
        int id PK
        string container_id
        string name
        string image
        string status
        string ports
        float cpu_pct
        int mem_mb
        datetime created_at
    }
    
    ALERTS {
        int id PK
        string title
        string severity
        string resource
        boolean dismissed
        datetime created_at
    }
    
    ACTIVITY_LOG {
        int id PK
        int user_id FK
        string action
        string resource
        string color
        string ip_address
        datetime created_at
    }
    
    SECURITY_GROUPS ||--o{ SG_RULES : "contains"
    
    SECURITY_GROUPS {
        int id PK
        string name
        string sg_id
        string description
    }
    
    SG_RULES {
        int id PK
        int sg_id FK
        string direction
        string protocol
        string port_range
        string source
        string description
    }
```

### Database Tables
- users
- roles
- vms
- containers
- metrics
- alerts
- activity_log
- cron_jobs
- scripts
- security_groups
- sg_rules
- backups

## 8. MONITORING & RESOURCE MANAGEMENT
### Dashboard Monitoring
A real-time executive dashboard provides infrastructure metrics.
Monitored Metrics:
- CPU Utilization
- Memory Usage
- Disk Space
- Network In/Out
- System Uptime
- User Count
- Policy Count

### Dashboard Charts
- Authentication Events
- Role Distribution
- Cost Trends
- Monthly Activity

### Linux Resource Monitoring
Commands Simulated:
- df -h
- free -m
- top
- ps aux
- uptime

## 9. SECURITY IMPLEMENTATION
### IAM Users
Application Users:
- Administrator
- Manager
- Operational Staff

### Role-Based Access Control (RBAC)

#### RBAC Hierarchy Diagram
```mermaid
graph LR
    A[IdentityGuard Platform] --> B[Administrator]
    A --> C[Manager]
    A --> D[Operational Staff]
    
    B -->|Full Access| B1[Dashboard]
    B -->|Full Access| B2[Linux Admin]
    B -->|Full Access| B3[VM Deployment]
    B -->|Full Access| B4[Docker]
    B -->|Full Access| B5[Networking]
    B -->|Full Access| B6[Monitoring]
    B -->|Full Access| B7[Automation]
    B -->|Full Access| B8[RBAC]
    B -->|Full Access| B9[Reports]
    B -->|Full Access| B10[Pricing]
    
    C -->|Access| C1[Dashboard]
    C -->|Access| C2[Monitoring]
    C -->|Access| C3[Reports]
    C -->|Access| C4[User Mgmt]
    C -->|No Access| C5[RBAC Settings]
    
    D -->|Access| D1[Dashboard]
    D -->|Access| D2[Monitoring]
    D -->|Access| D3[Task Updates]
    D -->|No Access| D4[Admin Features]
```

#### Role Permissions Table
| Role               | Permissions                                      |
|--------------------|--------------------------------------------------|
| Administrator      | Full Access to all features                      |
| Manager            | Reporting, Incident Management, User Management  |
| Operational Staff  | Monitoring, Task Updates, Basic Operations       |

### Authentication
- JWT-based Authentication
- bcryptjs Password Hashing
- Session Management
- Last Login Tracking

## 10. AUTOMATION
### deploy.sh (Conceptual)
Functions:
- Application Deployment
- Service Configuration
- Environment Setup

### monitor.sh (Conceptual)
Functions:
- CPU Monitoring
- Memory Monitoring
- Disk Monitoring
- Alert Generation

### backup.sh (Conceptual)
Functions:
- Database Backup
- Recovery Preparation
- Archive Management

### Script Management
The platform includes built-in script management:
- Script Editor
- Script Execution
- Output Logging
- Script Categories

## 11. BACKUP & DISASTER RECOVERY
### Backup Strategy
Database backups are managed through the platform's backup module.
Backup Features:
- Automated Backups
- Backup Scheduling
- Backup History

### Backup Storage
Backups can be stored locally or integrated with cloud storage solutions.

## 12. PRODUCT MODULES
### Executive Dashboard
Provides real-time visibility into platform operations, metrics, alerts, and activity feed.

### Cloud Architecture
Visual representation of cloud infrastructure components.

### Linux Administration
User management, system logs, cron jobs, and SSH terminal access.

### VM Deployment
Launch and manage virtual machines with EC2-like interface.

### Database Management
Database configuration and management interface.

### Docker & Containers
Container orchestration, deployment, and monitoring.

### Networking
VPC and security group management.

### Monitoring & Metrics
System metrics, charts, and application logs.

### Automation Scripts
Script management and execution.

### RBAC & Access Control
Role-based access control and user permissions.

### Reports & Analytics
Comprehensive reports and analytics dashboards.

### Pricing Calculator
Cost breakdown and forecasting for cloud resources.

## 13. WORKFLOW MANAGEMENT
IdentityGuard implements an alert and incident management workflow:

### Incident Management Workflow
```mermaid
flowchart TD
    A[Alert Generated] --> B{Severity Level}
    B -->|Critical| C[Create Incident]
    B -->|Warning| D[Create Incident]
    B -->|Info| E[Log Only]
    
    C --> F[Severity Assessment]
    D --> F
    E --> Z[End]
    
    F --> G[Task Assignment]
    G --> H[Resolution in Progress]
    H --> I{Resolved?}
    I -->|No| H
    I -->|Yes| J[Verification]
    J --> K{Verified?}
    K -->|No| H
    K -->|Yes| L[Closure]
    L --> M[Post-Incident Review]
    M --> Z
```

## 14. EXECUTIVE REPORTING PORTAL
The executive reporting portal provides:
- System Health Overview
- Alert Analytics
- User Activity Trends
- Resource Utilization Trends
- Cost Reports
- Performance Reports

## 15. SCALABILITY & EXPANSION MANAGEMENT
Future Enhancements:
- Multi-Region Deployment
- Auto Scaling
- Load Balancing
- Database Replication
- Disaster Recovery Site
- Kubernetes Orchestration
- Cloud Provider Integration (AWS, Azure, GCP)

## 16. PRICING STRATEGY
### Self-Hosted Deployment
The platform is open-source and can be self-hosted.

### Conceptual Cloud Pricing (For Reference)
Based on AWS Mumbai (ap-south-1) region:

| Service               | Configuration               | Monthly Cost (INR) |
|-----------------------|-----------------------------|--------------------|
| Amazon EC2            | t3.micro Ubuntu Instance    | ₹700               |
| Amazon RDS SQLite     | (Self-hosted)               | ₹0                 |
| Amazon S3 Storage     | (Optional integration)      | ₹25                |
| CloudWatch Monitoring | (Optional integration)      | ₹150               |
| Data Transfer         | Estimated Network Traffic   | ₹250               |
| IAM                   | User & Role Management      | ₹0                 |
| Security Groups & VPC | Network Security            | ₹0                 |

**Total Estimated Monthly Cost (Conceptual): ₹1,125 per month**

### Cost Optimization Recommendations
- Utilize AWS Free Tier during development
- Use Reserved Instances for long-term workloads
- Implement S3 Lifecycle Policies
- Enable CloudWatch alerts for underutilized resources
- Schedule automatic shutdown of non-production environments
- Optimize containers to reduce resource consumption

## 17. FUTURE SCOPE
- Multi-cloud provider integration (AWS, Azure, GCP)
- Kubernetes orchestration
- Advanced predictive analytics
- AI-powered threat detection
- SSO/SAML integration
- Multi-factor authentication (MFA)
- API key management
- Audit log enhancements
- Custom policy engine
- Terraform/Infrastructure as Code integration

## 18. CONCLUSION
The IdentityGuard IAM Cloud Platform successfully demonstrates cloud infrastructure management, identity and access control, monitoring, automation, networking, database management, backup and recovery, role-based access control, and centralized operational visibility using modern web technologies.

The project provides a scalable and secure foundation capable of supporting future growth while maintaining operational efficiency, reliability, and disaster recovery readiness.

## 19. REFERENCES
- Node.js Documentation
- Express.js Documentation
- SQLite Documentation
- Docker Documentation
- JWT Documentation
- bcryptjs Documentation
- Chart.js Documentation

## 20. REQUIREMENT MAPPING
| Problem Statement Requirement       | Implementation                                  |
|--------------------------------------|-------------------------------------------------|
| Cloud Architecture                   | Multi-layer Architecture Diagram                |
| Linux Administration                 | Integrated Terminal, Linux User Management      |
| Cloud VM Deployment                  | VM Management Interface                         |
| Cloud Databases                      | SQLite Database + Tables                        |
| Docker & Containerization            | Docker Container Management                     |
| Cloud Networking                     | Security Group Management                       |
| Monitoring                           | Dashboard + Metrics + Charts                    |
| Automation                           | Script Management + API                         |
| Reporting                            | Executive Dashboard + Analytics                 |
| RBAC                                 | User Roles + Permissions                        |
| Backup & Recovery                    | Backup Module                                   |

## Installation & Usage
1. Install dependencies:
```bash
npm install
```

2. Start the server:
```bash
npm start
```

3. Open your browser and navigate to: `http://localhost:3000`
