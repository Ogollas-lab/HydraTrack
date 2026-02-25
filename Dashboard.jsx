import React, { useState, useEffect } from 'react';
import {
  Grid,
  Paper,
  Typography,
  Box,
  Card,
  CardContent,
  IconButton,
  Chip,
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Alert,
  AlertTitle,
  Button,
  Divider,
  Avatar,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  ListItemSecondaryAction,
  useTheme,
} from '@mui/material';
import {
  TrendingUp,
  TrendingDown,
  Water,
  LocationOn,
  Warning,
  CheckCircle,
  Error,
  Schedule,
  AttachMoney,
  Speed,
  Assignment,
  Photo,
  People,
  MoreVert,
  Refresh,
  Download,
  Map as MapIcon,
} from '@mui/icons-material';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, Legend } from 'recharts';
import { useDispatch, useSelector } from 'react-redux';
import { fetchDashboardData } from '../store/dashboardSlice';
import MapView from '../components/MapView';
import StatCard from '../components/StatCard';
import AlertFeed from '../components/AlertFeed';
import ProjectTimeline from '../components/ProjectTimeline';

const COLORS = ['#0a4b7a', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

const Dashboard = () => {
  const theme = useTheme();
  const dispatch = useDispatch();
  const { data, loading, error } = useSelector((state) => state.dashboard);
  const [timeRange, setTimeRange] = useState('month');

  useEffect(() => {
    dispatch(fetchDashboardData());
    
    // Refresh every 30 seconds
    const interval = setInterval(() => {
      dispatch(fetchDashboardData());
    }, 30000);
    
    return () => clearInterval(interval);
  }, [dispatch]);

  if (error) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">
          <AlertTitle>Error Loading Dashboard</AlertTitle>
          {error}
        </Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ flexGrow: 1, p: 3 }}>
      {/* Header */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
        <Box>
          <Typography variant="h4" gutterBottom fontWeight="bold">
            Command Center Dashboard
          </Typography>
          <Typography variant="subtitle1" color="text.secondary">
            Real-time overview of all NWHSA water infrastructure projects
          </Typography>
        </Box>
        <Box>
          <Button 
            variant="outlined" 
            startIcon={<Download />}
            sx={{ mr: 2 }}
          >
            Export Report
          </Button>
          <Button 
            variant="contained" 
            startIcon={<Refresh />}
            onClick={() => dispatch(fetchDashboardData())}
          >
            Refresh Data
          </Button>
        </Box>
      </Box>

      {/* KPI Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard
            title="Total Projects"
            value={data?.summary?.total_projects || 124}
            change={+12}
            icon={<Water />}
            color={theme.palette.primary.main}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard
            title="Total Budget"
            value={`KES ${(data?.summary?.total_budget / 1e9 || 8.2).toFixed(1)}B`}
            change={+8.5}
            icon={<AttachMoney />}
            color={theme.palette.success.main}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard
            title="Avg. Progress"
            value={`${data?.summary?.average_completion || 64}%`}
            change={+5}
            icon={<Speed />}
            color={theme.palette.info.main}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard
            title="Delayed Projects"
            value={data?.summary?.delayed_projects || 18}
            change={-2}
            icon={<Schedule />}
            color={theme.palette.warning.main}
          />
        </Grid>
      </Grid>

      {/* Main Content Grid */}
      <Grid container spacing={3}>
        {/* Map View */}
        <Grid item xs={12} lg={8}>
          <Paper sx={{ p: 2, display: 'flex', flexDirection: 'column', height: 500 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
              <Typography variant="h6" fontWeight="bold">
                Project Locations Map
              </Typography>
              <Box>
                <Chip 
                  icon={<LocationOn />} 
                  label={`${data?.mapData?.features?.length || 0} Active Projects`} 
                  color="primary" 
                  variant="outlined"
                  size="small"
                />
                <IconButton size="small" sx={{ ml: 1 }}>
                  <MapIcon />
                </IconButton>
              </Box>
            </Box>
            <Box sx={{ flexGrow: 1, borderRadius: 1, overflow: 'hidden' }}>
              <MapView data={data?.mapData} />
            </Box>
          </Paper>
        </Grid>

        {/* Alerts Feed */}
        <Grid item xs={12} lg={4}>
          <Paper sx={{ p: 2, display: 'flex', flexDirection: 'column', height: 500 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Typography variant="h6" fontWeight="bold">
                Critical Alerts
              </Typography>
              <Chip 
                label={`${data?.alerts?.length || 0} Active`} 
                color="error" 
                size="small"
              />
            </Box>
            <Divider />
            <Box sx={{ flexGrow: 1, overflow: 'auto', mt: 2 }}>
              <AlertFeed alerts={data?.alerts || []} />
            </Box>
          </Paper>
        </Grid>

        {/* Progress Chart */}
        <Grid item xs={12} lg={8}>
          <Paper sx={{ p: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
              <Typography variant="h6" fontWeight="bold">
                Project Progress Timeline
              </Typography>
              <Box>
                <Button 
                  size="small" 
                  variant={timeRange === 'week' ? 'contained' : 'text'}
                  onClick={() => setTimeRange('week')}
                >
                  Week
                </Button>
                <Button 
                  size="small" 
                  variant={timeRange === 'month' ? 'contained' : 'text'}
                  onClick={() => setTimeRange('month')}
                >
                  Month
                </Button>
                <Button 
                  size="small" 
                  variant={timeRange === 'year' ? 'contained' : 'text'}
                  onClick={() => setTimeRange('year')}
                >
                  Year
                </Button>
              </Box>
            </Box>
            <Box sx={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={data?.timeline || []}
                  margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip />
                  <Area 
                    type="monotone" 
                    dataKey="average_progress" 
                    stroke={theme.palette.primary.main} 
                    fill={theme.palette.primary.light} 
                    fillOpacity={0.3}
                    name="Avg Progress %"
                  />
                  <Area 
                    type="monotone" 
                    dataKey="projects_reported" 
                    stroke={theme.palette.success.main} 
                    fill={theme.palette.success.light} 
                    fillOpacity={0.3}
                    name="Projects Reported"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </Box>
          </Paper>
        </Grid>

        {/* Budget Distribution */}
        <Grid item xs={12} lg={4}>
          <Paper sx={{ p: 2, height: 400 }}>
            <Typography variant="h6" fontWeight="bold" gutterBottom>
              Budget by Category
            </Typography>
            <Box sx={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data?.budgetByCategory || []}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                    outerRadius={80}
                    fill="#8884d8"
                    dataKey="value"
                  >
                    {(data?.budgetByCategory || []).map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </Box>
          </Paper>
        </Grid>

        {/* At-Risk Projects */}
        <Grid item xs={12}>
          <Paper sx={{ p: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Typography variant="h6" fontWeight="bold">
                Projects Requiring Attention
              </Typography>
              <Button size="small" endIcon={<MoreVert />}>
                View All
              </Button>
            </Box>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Project Name</TableCell>
                    <TableCell>County</TableCell>
                    <TableCell>Contractor</TableCell>
                    <TableCell>Progress</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Delay</TableCell>
                    <TableCell>Last Report</TableCell>
                    <TableCell>Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(data?.atRiskProjects || []).map((project) => (
                    <TableRow key={project.id} hover>
                      <TableCell>
                        <Typography fontWeight="medium">{project.name}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {project.code}
                        </Typography>
                      </TableCell>
                      <TableCell>{project.county}</TableCell>
                      <TableCell>{project.contractor}</TableCell>
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center' }}>
                          <Box sx={{ width: 80, mr: 1 }}>
                            <LinearProgress 
                              variant="determinate" 
                              value={project.progress} 
                              color={project.progress > 70 ? 'success' : project.progress > 40 ? 'warning' : 'error'}
                              sx={{ height: 8, borderRadius: 4 }}
                            />
                          </Box>
                          <Typography variant="body2">{project.progress}%</Typography>
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Chip 
                          label={project.status}
                          color={
                            project.status === 'ONGOING' ? 'success' :
                            project.status === 'STALLED' ? 'error' :
                            'warning'
                          }
                          size="small"
                        />
                      </TableCell>
                      <TableCell>
                        {project.delay > 0 ? (
                          <Chip 
                            icon={<Warning />}
                            label={`${project.delay} days`}
                            color="warning"
                            size="small"
                            variant="outlined"
                          />
                        ) : (
                          'None'
                        )}
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">
                          {new Date(project.lastReport).toLocaleDateString()}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Button size="small" variant="outlined" color="primary">
                          View
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>

        {/* Contractor Performance */}
        <Grid item xs={12} lg={6}>
          <Paper sx={{ p: 2 }}>
            <Typography variant="h6" fontWeight="bold" gutterBottom>
              Top Contractors by Value
            </Typography>
            <Box sx={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data?.contractors || []}
                  layout="vertical"
                  margin={{ top: 5, right: 30, left: 100, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" />
                  <YAxis type="category" dataKey="name" width={100} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="projectCount" fill={theme.palette.primary.main} name="Projects" />
                  <Bar dataKey="totalValue" fill={theme.palette.success.main} name="Contract Value (KES)" />
                </BarChart>
              </ResponsiveContainer>
            </Box>
          </Paper>
        </Grid>

        {/* Recent Activity */}
        <Grid item xs={12} lg={6}>
          <Paper sx={{ p: 2 }}>
            <Typography variant="h6" fontWeight="bold" gutterBottom>
              Recent Site Reports
            </Typography>
            <List>
              {(data?.recentReports || []).map((report) => (
                <ListItem key={report.id} divider>
                  <ListItemAvatar>
                    <Avatar sx={{ bgcolor: theme.palette.primary.light }}>
                      <Assignment />
                    </Avatar>
                  </ListItemAvatar>
                  <ListItemText
                    primary={report.projectName}
                    secondary={
                      <>
                        <Typography component="span" variant="body2" color="text.primary">
                          {report.engineer}
                        </Typography>
                        {` — ${report.progress}% complete • ${new Date(report.date).toLocaleString()}`}
                      </>
                    }
                  />
                  <ListItemSecondaryAction>
                    <IconButton edge="end" size="small">
                      <Photo />
                    </IconButton>
                  </ListItemSecondaryAction>
                </ListItem>
              ))}
            </List>
          </Paper>
        </Grid>
      </Grid>
    </Box>
  );
};

export default Dashboard;